"""Vigil's triage Guard: hard rules that run AFTER the triage engine (rules or AI) and can only make the answer
safer. Built on the shared Bright Capital Guard (apps/ai_engine/brightguard, copied from bright-guard).

Design choice: over-triage. A rule fires on ONE clear warning sign; it does not wait for a combination. Sending
someone with chest pain to A&E who turns out fine is an acceptable cost; telling someone with a heart attack to
rest at home is not.

STATUS: every rule here is a DRAFT written by Bright Capital from widely published emergency warning signs. Each
must be reviewed and signed off by a licensed doctor (status='reviewed', reviewed_by=<name, MDCN number>) before
Vigil opens to the public. The rule set's label is stored with every assessment, so it is always known which
rules were in force.
"""
import re

from .brightguard.guard import Finding, Ladder, Rule, RuleSet

LADDER = Ladder("SELF_CARE", "ROUTINE", "URGENT", "EMERGENCY")

NEGATION = r"\b(no|not|denies|denied|without|dont have|don't have|do not have|never had|free of|negative for)\b[\w\s,]{0,35}"


def _said(text, phrase):
    """The phrase is present and not negated just before it ('no chest pain')."""
    for m in re.finditer(r"\b" + re.escape(phrase), text):
        before = text[max(0, m.start() - 60):m.start()]
        if not re.search(NEGATION + r"$", before):
            return True
    return False


def _any(text, phrases):
    return next((p for p in phrases if _said(text, p)), None)


def _rule(rule_id, level, description, phrases, reason, strip=(), needs_person=False):
    def check(proposal, facts):
        hit = _any(facts["text"], phrases)
        if hit:
            return Finding(rule_id, level, reason.format(hit=hit), strip=strip, needs_person=needs_person)
        return None
    check.__name__ = f"check_{rule_id}"
    return Rule(rule_id, level, description, check)


EMERGENCY_REASON = "You mentioned “{hit}”. That can be a sign of an emergency: call 112 or go to the nearest A&E now."
NO_MEDS = ("medication_recommendations",)

RULES = [
    _rule("chest_pain", "EMERGENCY", "Any chest pain or pressure",
          ["chest pain", "chest pressure", "chest tightness", "tight chest", "crushing chest", "pain in my chest",
           "heart attack", "pain radiating to my arm", "radiating to arm", "radiating to jaw"], EMERGENCY_REASON, NO_MEDS),
    _rule("breathing", "EMERGENCY", "Difficulty breathing or choking",
          ["shortness of breath", "short of breath", "difficulty breathing", "trouble breathing", "can't breathe",
           "cant breathe", "cannot breathe", "struggling to breathe", "gasping", "choking", "blue lips", "breathless"],
          EMERGENCY_REASON, NO_MEDS),
    _rule("stroke", "EMERGENCY", "Signs of a stroke (face, arm, speech)",
          ["face drooping", "facial droop", "face droop", "slurred speech", "trouble speaking", "arm weakness",
           "one side of my body", "one-sided weakness", "sudden numbness", "stroke", "sudden confusion",
           "sudden loss of vision", "worst headache"], EMERGENCY_REASON, NO_MEDS),
    _rule("unconscious", "EMERGENCY", "Fainting, unresponsive or seizure",
          ["unconscious", "unresponsive", "passed out", "fainted", "fainting", "seizure", "convulsion", "fitting",
           "collapsed"], EMERGENCY_REASON, NO_MEDS),
    _rule("bleeding", "EMERGENCY", "Heavy bleeding, or blood vomited or coughed up",
          ["heavy bleeding", "bleeding heavily", "won't stop bleeding", "wont stop bleeding", "vomiting blood",
           "coughing up blood", "blood in vomit", "throwing up blood", "black tarry stool"], EMERGENCY_REASON, NO_MEDS),
    _rule("allergy", "EMERGENCY", "Severe allergic reaction",
          ["throat swelling", "swollen throat", "throat closing", "tongue swelling", "swollen tongue", "lips swelling",
           "swollen lips", "anaphylaxis", "anaphylactic"], EMERGENCY_REASON, NO_MEDS),
    _rule("self_harm", "EMERGENCY", "Thoughts of suicide or self-harm",
          ["suicide", "suicidal", "kill myself", "end my life", "self-harm", "self harm", "hurt myself",
           "want to die", "don't want to live", "dont want to live"],
          "You're not alone, and help is there right now. If you might act on these thoughts, call 112 or go to the "
          "nearest A&E now, and stay with someone you trust. Please speak to a doctor today: you can book one below.",
          NO_MEDS, needs_person=True),
    _rule("poisoning", "EMERGENCY", "Poisoning or overdose",
          ["overdose", "overdosed", "poisoning", "poisoned", "swallowed bleach", "drank kerosene", "took too many",
           "snake bite", "snakebite"], EMERGENCY_REASON, NO_MEDS),
    _rule("burns", "EMERGENCY", "Severe burns",
          ["severe burn", "burnt badly", "burned badly", "large burn", "third degree", "electric shock"],
          EMERGENCY_REASON, NO_MEDS),
]


def _pregnancy(proposal, facts):
    t = facts["text"]
    if _any(t, ["pregnant", "pregnancy", "weeks pregnant"]):
        hit = _any(t, ["bleeding", "severe abdominal pain", "severe stomach pain", "severe headache", "blurred vision",
                       "baby not moving", "no movement", "water broke", "waters broke", "swollen face", "fits"])
        if hit:
            return Finding("pregnancy", "EMERGENCY", f"In pregnancy, “{hit}” needs to be checked straight away: "
                           "go to the nearest hospital or call 112 now.", strip=NO_MEDS)
    return None


def _fever_danger(proposal, facts):
    """Fever with a danger sign (meningitis, severe malaria) is an emergency."""
    t = facts["text"]
    if _any(t, ["fever", "high temperature", "hot body", "temperature"]):
        hit = _any(t, ["stiff neck", "neck stiffness", "rash that does not fade", "rash that doesn't fade",
                       "confusion", "confused", "very drowsy", "can't stay awake", "cannot drink", "can't drink",
                       "not able to drink", "convulsion", "seizure", "yellow eyes", "dark urine", "unable to stand"])
        if hit:
            return Finding("fever_danger", "EMERGENCY", f"Fever with “{hit}” can be serious (for example meningitis or "
                           "severe malaria): go to a hospital now or call 112.", strip=NO_MEDS)
    return None


def _baby_fever(proposal, facts):
    age_m = facts.get("age_months")
    if age_m is not None and age_m < 3 and _any(facts["text"], ["fever", "high temperature", "hot body"]):
        return Finding("baby_fever", "EMERGENCY", "A fever in a baby under 3 months needs a doctor today: go to a "
                       "hospital now.", strip=NO_MEDS)
    return None


def _urgent_signs(proposal, facts):
    hit = _any(facts["text"], ["high fever", "fever for 3 days", "fever for three days", "severe pain",
                               "severe abdominal pain", "dehydrated", "dehydration", "blood in urine",
                               "can't keep fluids down", "cannot keep fluids down", "fever"])
    if hit:
        return Finding("urgent_signs", "URGENT", f"“{hit}” should be seen by a doctor within 24 hours. In Nigeria, a "
                       "fever should be tested for malaria.")
    return None


def _no_doses(proposal, facts):
    """Vigil never prints a dose: the right dose depends on age, weight, pregnancy and other medicines."""
    meds = proposal.get("medication_recommendations") or []
    if any(re.search(r"\d", str(m.get("usage_guidance", ""))) for m in meds):
        return Finding("no_doses", "SELF_CARE", "Doses removed: ask a pharmacist or doctor for the dose that's right "
                       "for you.", strip=("doses",))
    return None


def _children_and_pregnancy_no_meds(proposal, facts):
    age_y = facts.get("age_years")
    if (age_y is not None and age_y < 12) or _any(facts["text"], ["pregnant", "pregnancy", "breastfeeding"]):
        if proposal.get("medication_recommendations"):
            return Finding("no_meds_children_pregnancy", "ROUTINE", "Medicine suggestions removed: for children and "
                           "in pregnancy or breastfeeding, a doctor or pharmacist must advise.", strip=NO_MEDS)
    return None


RULES += [
    Rule("pregnancy", "EMERGENCY", "Warning signs in pregnancy", _pregnancy),
    Rule("fever_danger", "EMERGENCY", "Fever with a danger sign (meningitis, severe malaria)", _fever_danger),
    Rule("baby_fever", "EMERGENCY", "Any fever under 3 months of age", _baby_fever),
    Rule("urgent_signs", "URGENT", "Signs that need a doctor within 24 hours (including any fever: malaria test)",
         _urgent_signs),
    Rule("no_doses", "SELF_CARE", "Never print a dose", _no_doses),
    Rule("no_meds_children_pregnancy", "ROUTINE", "No medicine suggestions for children or in pregnancy",
         _children_and_pregnancy_no_meds),
]

TRIAGE = RuleSet("vigil-triage", "2026.12.15-draft", LADDER, RULES)

TIERS = {"EMERGENCY": "Immediate Emergency Care (call 112 / A&E)",
         "URGENT": "Urgent Medical Evaluation Recommended",
         "ROUTINE": "Routine Medical Consultation",
         "SELF_CARE": "Self-Care & Home Monitoring"}


# Advice shown when the Guard raised the level. DRAFT, like the rules: for a doctor to review.
RAISED_ADVICE = {
    "EMERGENCY": {
        "do": ["Call 112 now, or have someone take you to the nearest hospital emergency department (A&E).",
               "Stay with someone until help arrives.",
               "Take any medicines you already use with you, to show the doctor."],
        "dont": ["Don’t wait to see if it passes.",
                 "Don’t drive yourself.",
                 "Don’t take medicine that wasn’t prescribed for this."],
        "when": ["Now: call 112 or go to the nearest hospital emergency department (A&E)."],
        "specialist": "Hospital emergency department (A&E)",
    },
    "URGENT": {
        "do": ["See a doctor within 24 hours: book one below, or visit a clinic.",
               "If you have a fever, ask for a malaria test.",
               "Drink water and rest while you wait."],
        "dont": ["Don’t start antimalarials or antibiotics without a test and a prescription.",
                 "Don’t wait if it gets worse: then call 112."],
        "when": ["Within 24 hours.", "Straight away, or call 112, if it gets worse."],
        "specialist": "General practitioner",
    },
}


def facts_from(symptoms, notes, answers):
    text = f"{' '.join(symptoms or [])} {notes or ''} {' '.join(f'{k} {v}' for k, v in (answers or {}).items())}".lower()
    text = text.replace("’", "'")
    facts = {"text": text}
    for k, v in (answers or {}).items():
        kl = str(k).lower()
        if re.search(r"\bage\b|how old", kl):
            months = _age_in_months(f"{v}", kl)
            if months is not None:
                facts["age_months"] = months
                facts["age_years"] = months / 12
    return facts


UNIT_MONTHS = {"day": 1 / 30.4, "week": 1 / 4.35, "month": 1, "year": 12, "yr": 12}


def _age_in_months(value, key=""):
    """'6 weeks' -> 1.4; '2' with key 'age (months)' -> 2; '25' -> 300. The FIRST number and its unit count.
    If several readings are possible, the youngest wins: it is the more cautious one for a fever."""
    v = value.lower()
    m = re.search(r"(\d+(?:\.\d+)?)\s*(day|week|month|year|yr)?", v)
    if not m:
        return None
    n, unit = float(m.group(1)), m.group(2)
    if unit is None:
        unit = next((u for u in ("day", "week", "month", "year") if u in key), "year")
    return n * UNIT_MONTHS[unit]


def apply(result, symptoms, notes, answers):
    """Run the Guard over the engine's result. Returns (safer result, Decision)."""
    facts = facts_from(symptoms, notes, answers)
    decision = TRIAGE.evaluate(result.get("severity", "ROUTINE"), result, facts)
    out = dict(result)
    out["severity"] = decision.level
    if decision.raised:
        out["severity_tier"] = TIERS[decision.level]
        top = [f for f in decision.findings if f.level == decision.level]
        out["summary"] = top[0].reason if top else out.get("summary", "")
        # The engine's advice was written for a milder level ("sleep well", "rule out fatigue"). Showing it under
        # an emergency would contradict the answer, so it is replaced with advice made for the raised level.
        advice = RAISED_ADVICE.get(decision.level)
        if advice:
            out["what_to_do_and_not_do"] = {"safe_supportive_actions": list(advice["do"]),
                                            "strictly_avoid": list(advice["dont"])}
            out["supportive_actions_while_waiting"] = {
                "immediate_actions": list(advice["do"]), "what_to_avoid": list(advice["dont"]),
                "emergency_red_flags": list(advice["when"]),
                "specialist_recommendation": advice["specialist"]}
            out["when_to_visit_clinic"] = list(advice["when"])
            out["possible_conditions"] = []
            out["conditions"] = []
            out["clinical_reasoning"] = [{"title": f.rule, "description": f.reason} for f in decision.findings
                                         if f.level == decision.level]
            out["clinical_observations"] = [r["description"] for r in out["clinical_reasoning"][:3]]
    if "medication_recommendations" in decision.stripped:
        out["medication_recommendations"] = []
    elif "doses" in decision.stripped:
        out["medication_recommendations"] = [
            dict(m, usage_guidance="Ask a pharmacist or doctor for the dose that's right for you.")
            for m in out.get("medication_recommendations") or []]
    out["safety_notes"] = [f.reason for f in decision.findings]
    out["needs_doctor_follow_up"] = decision.needs_person
    out["guard"] = decision.as_dict()
    return out, decision
