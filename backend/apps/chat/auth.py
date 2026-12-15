"""WebSocket sign-in for chat. The browser can't send an Authorization header on a WebSocket, so the app passes
its access token as ?token=. The token is checked exactly like the API checks it."""
from __future__ import annotations

from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from django.contrib.auth.models import AnonymousUser


@database_sync_to_async
def _user_for(token: str):
    from rest_framework_simplejwt.authentication import JWTAuthentication
    from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
    auth = JWTAuthentication()
    try:
        return auth.get_user(auth.get_validated_token(token))
    except (InvalidToken, TokenError, Exception):
        return AnonymousUser()


class JWTAuthMiddleware:
    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        token = (parse_qs(scope.get('query_string', b'').decode()).get('token') or [''])[0]
        scope = dict(scope, user=await _user_for(token) if token else AnonymousUser())
        return await self.inner(scope, receive, send)
