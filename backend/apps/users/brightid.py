"""Continue with Bright ID: sign in to Vigil with the one Bright Capital account.

Flow (the browser never holds Vigil tokens in a URL):
  1. GET  /api/auth/brightid/start      -> remembers state/nonce/PKCE in a signed, HttpOnly cookie and
                                           sends the browser to Bright ID
  2. GET  /api/auth/brightid/callback   -> Bright ID sends the browser back; the code is exchanged server to
                                           server and the ID token verified; the person is matched to a Vigil
                                           account; the browser goes to /auth/brightid#ticket=<one-time ticket>
  3. POST /api/auth/brightid/exchange   -> the web app trades the ticket (60 s, single use) for Vigil's usual
                                           sign-in tokens, exactly as the password sign-in returns them
  GET  /api/auth/brightid/status        -> {"enabled": bool} so the button only shows when it's configured

Matching a person to a Vigil account:
  - already linked (same Bright ID)                            -> that account
  - a Vigil account with the same email (Bright ID proved the
    person owns that inbox)                                    -> linked once, then as above
  - none                                                       -> a new patient account (doctors still
                                                                  register through Vigil, with their MDCN number)
  Never linked: staff/admin accounts (they keep Vigil's own sign-in) and deactivated accounts (for example the
  locked demo logins).
"""
import secrets

from django.conf import settings
from django.core import signing
from django.db import IntegrityError, transaction
from django.http import HttpResponseRedirect, JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_GET
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from .brightid_client import BrightID, BrightIDError
from .models import BrightIDLink, BrightIDTicket, User
from .serializers import UserSerializer

COOKIE = 'vigil_bid'
COOKIE_PATH = '/api/auth/brightid/'
PENDING_SALT = 'vigil.brightid.pending'
TICKET_SALT = 'vigil.brightid.ticket'
TICKET_SECONDS = 60


def _config():
    c = getattr(settings, 'BRIGHTID', {}) or {}
    if all(c.get(k) for k in ('issuer', 'client_id', 'client_secret', 'redirect_uri')):
        return c
    return None


def _client(c):
    return BrightID(c['issuer'], c['client_id'], c['client_secret'], c['redirect_uri'])


def _web(path):
    """Where the web app lives: same address on our own server (relative), or VIGIL_WEB_ORIGIN."""
    return (getattr(settings, 'VIGIL_WEB_ORIGIN', '') or '').rstrip('/') + path


def _fail(reason):
    return HttpResponseRedirect(_web('/login?brightid=' + reason))


def issue_tokens(user):
    """The same response the password sign-in gives (serializers.LoginSerializer)."""
    refresh = RefreshToken.for_user(user)
    refresh['role'] = user.role
    refresh['name'] = user.full_name
    return {'email': user.email, 'user': UserSerializer(user).data,
            'token': str(refresh.access_token), 'refresh_token': str(refresh)}


def match_user(person):
    """Find or create the Vigil account for a verified Bright ID person. Returns (user, None) or (None, reason)."""
    sub, email = person['sub'], (person.get('email') or '').strip().lower()
    if not person.get('email_verified') or not email:
        return None, 'unverified'
    link = BrightIDLink.objects.select_related('user').filter(sub=sub).first()
    if link:
        user = link.user
    else:
        user = User.objects.filter(email__iexact=email).first()
        if user is None:
            first, _, last = (person.get('name') or '').strip().partition(' ')
            user = User.objects.create_user(email=email, password=None, first_name=first[:100] or 'Vigil',
                                            last_name=last[:100], role='patient', is_email_verified=True)
            user.set_unusable_password()
            user.save(update_fields=['password'])
        if user.is_staff or user.is_superuser or user.role == 'admin':
            return None, 'staff'
        if BrightIDLink.objects.filter(user=user).exists():
            return None, 'other_brightid'       # this Vigil account is tied to a different Bright ID
        try:
            with transaction.atomic():
                BrightIDLink.objects.create(user=user, sub=sub)
        except IntegrityError:
            return None, 'retry'
    if not user.is_active:
        return None, 'inactive'
    if user.is_staff or user.is_superuser or user.role == 'admin':
        return None, 'staff'
    if not user.is_email_verified:
        # Bright ID has just proved the inbox is theirs. Whoever set this account's password never proved that,
        # so the password is wiped: otherwise someone who registered with another person's email could sign
        # in to the now-verified account with it.
        user.is_email_verified = True
        user.set_unusable_password()
        user.save(update_fields=['is_email_verified', 'password'])
    BrightIDLink.objects.filter(user=user).update(last_sign_in=timezone.now())
    return user, None


@require_GET
def status_view(request):
    return JsonResponse({'enabled': _config() is not None})


@require_GET
def start(request):
    c = _config()
    if not c:
        return _fail('off')
    url, pending = _client(c).start()
    resp = HttpResponseRedirect(url)
    resp.set_cookie(COOKIE, signing.dumps(pending, salt=PENDING_SALT), max_age=900, path=COOKIE_PATH,
                    httponly=True, secure=not settings.DEBUG, samesite='Lax')
    return resp


@require_GET
def callback(request):
    c = _config()
    if not c:
        return _fail('off')
    try:
        pending = signing.loads(request.COOKIES.get(COOKIE, ''), salt=PENDING_SALT, max_age=900)
    except signing.BadSignature:
        return _fail('expired')
    try:
        person = _client(c).finish(pending, request.GET)
    except BrightIDError:
        return _fail('failed')
    user, reason = match_user(person)
    if not user:
        return _fail(reason)
    ticket = signing.dumps({'uid': str(user.pk), 'jti': secrets.token_urlsafe(16)}, salt=TICKET_SALT)
    resp = HttpResponseRedirect(_web('/auth/brightid#ticket=' + ticket))
    resp.delete_cookie(COOKIE, path=COOKIE_PATH)
    return resp


class ExchangeView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        try:
            data = signing.loads(str(request.data.get('ticket', '')), salt=TICKET_SALT, max_age=TICKET_SECONDS)
        except signing.BadSignature:
            return Response({'detail': 'This sign-in link has expired. Try again.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            with transaction.atomic():
                BrightIDTicket.objects.create(jti=data['jti'])
        except IntegrityError:
            return Response({'detail': 'This sign-in link was already used.'}, status=status.HTTP_400_BAD_REQUEST)
        BrightIDTicket.objects.filter(used_at__lt=timezone.now() - timezone.timedelta(days=1)).delete()
        user = User.objects.filter(pk=data['uid'], is_active=True).first()
        if not user:
            return Response({'detail': 'This account is not active.'}, status=status.HTTP_400_BAD_REQUEST)
        return Response(issue_tokens(user))
