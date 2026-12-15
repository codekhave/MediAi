# Copied from Bright ID (client/brightid_client.py). Update by copying the newer file, not by editing here.
"""Bright ID for products: copy this one file into a product (Vigil, Pulse, Keystone...).

    bid = BrightID(issuer="https://id.example.org", client_id="vigil", client_secret=SECRET,
                   redirect_uri="https://vigil.example.org/auth/brightid/callback")

    # 1. start: keep `pending` in the user's session (server side), send them to `url`
    url, pending = bid.start()
    # 2. callback: Bright ID sends them back with ?code=...&state=...
    person = bid.finish(pending, request_args)   # -> {"sub", "email", "email_verified", "name"}

Needs only `cryptography`. Verifies every token's signature, issuer, audience, expiry, nonce and state.
"""
import base64
import hashlib
import hmac
import json
import secrets
import time
import urllib.parse
import urllib.request

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey


class BrightIDError(Exception):
    pass


def _b64u(b):
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def _unb64u(s):
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


class BrightID:
    JWKS_TTL = 3600

    def __init__(self, issuer, client_id, client_secret, redirect_uri, timeout=10, opener=None):
        self.issuer = issuer.rstrip("/")
        self.client_id, self.client_secret, self.redirect_uri = client_id, client_secret, redirect_uri
        self.timeout = timeout
        self._open = opener or urllib.request.urlopen
        self._jwks, self._jwks_at = None, 0

    def start(self):
        verifier = _b64u(secrets.token_bytes(48))
        pending = {"state": secrets.token_urlsafe(24), "nonce": secrets.token_urlsafe(24), "verifier": verifier,
                   "at": time.time()}
        q = {"response_type": "code", "client_id": self.client_id, "redirect_uri": self.redirect_uri,
             "scope": "openid profile email", "state": pending["state"], "nonce": pending["nonce"],
             "code_challenge": _b64u(hashlib.sha256(verifier.encode()).digest()), "code_challenge_method": "S256"}
        return f"{self.issuer}/authorize?{urllib.parse.urlencode(q)}", pending

    def finish(self, pending, args):
        if not pending or time.time() - pending.get("at", 0) > 900:
            raise BrightIDError("sign-in took too long; start again")
        if not hmac.compare_digest(str(args.get("state", "")), pending["state"]):
            raise BrightIDError("state mismatch")
        if args.get("error"):
            raise BrightIDError(f"Bright ID said: {args.get('error')}")
        body = urllib.parse.urlencode({"grant_type": "authorization_code", "code": args.get("code", ""),
                                       "redirect_uri": self.redirect_uri, "code_verifier": pending["verifier"]}).encode()
        auth = base64.b64encode(f"{self.client_id}:{self.client_secret}".encode()).decode()
        req = urllib.request.Request(self.issuer + "/token", data=body, headers={
            "Authorization": "Basic " + auth, "Content-Type": "application/x-www-form-urlencoded"})
        try:
            with self._open(req, timeout=self.timeout) as r:
                tok = json.loads(r.read())
        except Exception as ex:
            if hasattr(ex, "close"):
                ex.close()
            raise BrightIDError(f"code exchange failed: {getattr(ex, 'code', type(ex).__name__)}")
        claims = self.verify(tok["id_token"])
        if not hmac.compare_digest(str(claims.get("nonce", "")), pending["nonce"]):
            raise BrightIDError("nonce mismatch")
        if not claims.get("email_verified"):
            raise BrightIDError("email not verified")
        return {k: claims.get(k) for k in ("sub", "email", "email_verified", "name")}

    def jwks(self, refresh=False):
        if refresh or not self._jwks or time.time() - self._jwks_at > self.JWKS_TTL:
            with self._open(self.issuer + "/.well-known/jwks.json", timeout=self.timeout) as r:
                self._jwks, self._jwks_at = json.loads(r.read()), time.time()
        return self._jwks

    def verify(self, token, leeway=30):
        try:
            h64, c64, s64 = token.split(".")
            header, claims = json.loads(_unb64u(h64)), json.loads(_unb64u(c64))
        except (ValueError, AttributeError):
            raise BrightIDError("malformed token")
        if header.get("alg") != "EdDSA":
            raise BrightIDError("wrong algorithm")
        key = next((k for k in self.jwks()["keys"] if k["kid"] == header.get("kid")), None)
        if key is None:            # a key rotated in since we cached: fetch once more
            key = next((k for k in self.jwks(refresh=True)["keys"] if k["kid"] == header.get("kid")), None)
        if key is None:
            raise BrightIDError("unknown signing key")
        try:
            Ed25519PublicKey.from_public_bytes(_unb64u(key["x"])).verify(_unb64u(s64), f"{h64}.{c64}".encode())
        except (InvalidSignature, ValueError):
            raise BrightIDError("bad signature")
        now = time.time()
        if claims.get("iss") != self.issuer or claims.get("aud") != self.client_id:
            raise BrightIDError("token not for this product")
        if not (claims.get("exp", 0) + leeway > now >= claims.get("iat", now + 1) - leeway):
            raise BrightIDError("token expired")
        return claims
