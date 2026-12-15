# Copied from bright-guard (brightguard/guard.py). Update by copying the newer file, not by editing here.
"""The Guard: hard safety rules that sit outside any AI or engine, shared by every Bright Capital product.

Vigil's triage, Kin's spending limits, Keystone's structural checks and Lumen's motion limits all follow the
same rules:

1. The engine (an AI model, a rules engine, a planner) proposes.
2. The Guard's rules look at the proposal and the facts, and each may: allow it, raise it to a safer level,
   strip unsafe parts, require a person, or block it.
3. The final level is the SAFEST of the engine's and every rule's (`Ladder.safest`). A rule can never lower it,
   and nothing the engine says can switch a rule off.
4. Every decision names the rules that fired and the exact rule set (version + hash), so a Receipt can prove
   later which rules were in force.

Rules are plain functions: (proposal, facts) -> Finding or None. A rule that crashes is treated as firing at
its own level: if a safety check can't run, the answer is the cautious one, never "allowed".
"""
import hashlib
import inspect
import json
from dataclasses import dataclass, field


class Ladder:
    """Ordered levels, least to most cautious, e.g. ('self_care', 'routine', 'urgent', 'emergency')."""

    def __init__(self, *levels):
        if len(set(levels)) != len(levels) or len(levels) < 2:
            raise ValueError("a ladder needs two or more distinct levels")
        self.levels = tuple(levels)

    def rank(self, level):
        try:
            return self.levels.index(level)
        except ValueError:
            raise ValueError(f"{level!r} is not on the ladder {self.levels}")

    def safest(self, *levels):
        return max((lv for lv in levels if lv is not None), key=self.rank)


@dataclass(frozen=True)
class Finding:
    rule: str
    level: str                    # the level this rule requires at least
    reason: str                   # plain words, shown to the person or the reviewer
    strip: tuple = ()             # names of proposal parts that must be removed
    needs_person: bool = False    # a human must look before this goes ahead
    block: bool = False           # do not go ahead at all


@dataclass(frozen=True)
class Rule:
    id: str
    level: str
    description: str
    check: object                 # callable(proposal, facts) -> Finding | None
    status: str = "draft"         # draft -> reviewed (by a qualified person, named in reviewed_by)
    reviewed_by: str = ""


@dataclass
class Decision:
    level: str
    engine_level: str
    findings: list = field(default_factory=list)
    stripped: set = field(default_factory=set)
    needs_person: bool = False
    blocked: bool = False
    ruleset: str = ""             # "<name>@<version>#<hash>"

    @property
    def raised(self):
        return self.level != self.engine_level

    def as_dict(self):
        return {"level": self.level, "engine_level": self.engine_level, "raised": self.raised,
                "findings": [f.__dict__ | {"strip": list(f.strip)} for f in self.findings],
                "stripped": sorted(self.stripped), "needs_person": self.needs_person, "blocked": self.blocked,
                "ruleset": self.ruleset}


class RuleSet:
    def __init__(self, name, version, ladder, rules):
        ids = [r.id for r in rules]
        if len(set(ids)) != len(ids):
            raise ValueError("rule ids must be unique")
        for r in rules:
            ladder.rank(r.level)
        self.name, self.version, self.ladder, self.rules = name, version, ladder, tuple(rules)
        self.hash = self._fingerprint()

    def _fingerprint(self):
        """Changes whenever any rule's id, level, status or code changes."""
        h = hashlib.sha256(f"{self.name}|{self.version}|{self.ladder.levels}".encode())
        for r in self.rules:
            try:
                src = inspect.getsource(r.check)
            except (OSError, TypeError):
                src = repr(r.check)
            h.update(f"|{r.id}|{r.level}|{r.status}|{r.reviewed_by}|{src}".encode())
        return h.hexdigest()[:16]

    @property
    def label(self):
        return f"{self.name}@{self.version}#{self.hash}"

    def evaluate(self, engine_level, proposal, facts):
        """Run every rule. Returns a Decision whose level is never below the engine's."""
        self.ladder.rank(engine_level)
        findings = []
        for r in self.rules:
            try:
                f = r.check(proposal, facts)
            except Exception as ex:                       # a safety check that can't run fails safe
                f = Finding(r.id, r.level, f"safety check could not run ({type(ex).__name__}); treated as firing",
                            needs_person=True)
            if f is not None:
                if self.ladder.rank(f.level) < self.ladder.rank(r.level):
                    f = Finding(f.rule, r.level, f.reason, f.strip, f.needs_person, f.block)   # never below the rule's level
                findings.append(f)
        level = self.ladder.safest(engine_level, *(f.level for f in findings))
        return Decision(level=level, engine_level=engine_level, findings=findings,
                        stripped={s for f in findings for s in f.strip},
                        needs_person=any(f.needs_person for f in findings),
                        blocked=any(f.block for f in findings), ruleset=self.label)

    def describe(self):
        return [{"id": r.id, "level": r.level, "description": r.description, "status": r.status,
                 "reviewed_by": r.reviewed_by} for r in self.rules]


def digest(obj):
    """A stable fingerprint of inputs, for Receipts that must not store the raw (possibly private) data."""
    return hashlib.sha256(json.dumps(obj, sort_keys=True, default=str).encode()).hexdigest()
