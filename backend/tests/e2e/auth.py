"""A stand-in for Supabase Auth, enough of it for the browser to sign in for real."""

import json
import time
import uuid
from typing import Any

import jwt
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, Response
from jwt.algorithms import ECAlgorithm

TOKEN_SECONDS = 3600


class FakeSupabaseAuth:
    """Accounts in memory, each with its own id; tokens signed with a throwaway key."""

    def __init__(self, base_url: str) -> None:
        self._issuer = f"{base_url.rstrip('/')}/auth/v1"
        self._key = ec.generate_private_key(ec.SECP256R1())
        self._accounts: dict[str, dict[str, str]] = {}
        self._refresh: dict[str, str] = {}
        self.router = APIRouter(prefix="/auth/v1")
        self.router.get("/.well-known/jwks.json")(self.jwks)
        self.router.post("/signup")(self.sign_up)
        self.router.post("/token")(self.token)
        self.router.post("/logout")(self.sign_out)

    async def jwks(self) -> dict[str, Any]:
        key = json.loads(ECAlgorithm.to_jwk(self._key.public_key()))
        return {"keys": [{**key, "kid": "e2e", "alg": "ES256", "use": "sig"}]}

    async def sign_up(self, request: Request) -> JSONResponse:
        given = await request.json()
        email = given["email"]
        if email in self._accounts:
            return _refused("User already registered")
        self._accounts[email] = {"id": str(uuid.uuid4()), "password": given["password"]}
        return JSONResponse(self._session(email))

    async def token(self, request: Request, grant_type: str) -> JSONResponse:
        given = await request.json()
        if grant_type == "refresh_token":
            email = self._refresh.pop(given["refresh_token"], None)
            return JSONResponse(self._session(email)) if email else _refused("Expired")
        account = self._accounts.get(given["email"])
        if account is None or account["password"] != given["password"]:
            return _refused("Invalid login credentials")
        return JSONResponse(self._session(given["email"]))

    async def sign_out(self) -> Response:
        return Response(status_code=204)

    def _session(self, email: str) -> dict[str, Any]:
        now = int(time.time())
        user = {
            "id": self._accounts[email]["id"],
            "aud": "authenticated",
            "role": "authenticated",
            "email": email,
            "app_metadata": {"provider": "email"},
            "user_metadata": {},
            "created_at": "2026-01-01T00:00:00Z",
        }
        claims = {
            "sub": user["id"],
            "email": email,
            "aud": "authenticated",
            "iss": self._issuer,
            "iat": now,
            "exp": now + TOKEN_SECONDS,
        }
        refresh = uuid.uuid4().hex
        self._refresh[refresh] = email
        return {
            "access_token": jwt.encode(
                claims, self._key, algorithm="ES256", headers={"kid": "e2e"}
            ),
            "token_type": "bearer",
            "expires_in": TOKEN_SECONDS,
            "expires_at": now + TOKEN_SECONDS,
            "refresh_token": refresh,
            "user": user,
        }


def _refused(message: str) -> JSONResponse:
    return JSONResponse({"code": 400, "msg": message}, status_code=400)
