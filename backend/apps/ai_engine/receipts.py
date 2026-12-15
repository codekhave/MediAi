"""Vigil's Receipts book (shared Bright Capital Receipts library). One per process."""
import hashlib
import hmac
import os
import threading

from django.conf import settings

from .brightguard.receipts import Receipts

_book = None
_lock = threading.Lock()


def _key():
    explicit = os.environ.get('VIGIL_RECEIPT_KEY')
    if explicit:
        return explicit
    # Derived from the secret key, so it is never stored in code; set VIGIL_RECEIPT_KEY to manage it separately.
    return hmac.new(settings.SECRET_KEY.encode(), b'vigil.receipts', hashlib.sha256).hexdigest()


def book():
    global _book
    with _lock:
        if _book is None:
            path = os.environ.get('VIGIL_RECEIPTS_PATH') or os.path.join(settings.BASE_DIR, 'receipts.sqlite3')
            _book = Receipts(path, _key())
        return _book


def reset_for_tests(path):
    global _book
    with _lock:
        _book = Receipts(path, _key())
        return _book


def pseudonym(user_id):
    """The same person always gets the same pseudonym; the name and email never enter the Receipts."""
    return hmac.new(_key().encode(), str(user_id).encode(), hashlib.sha256).hexdigest()[:20]
