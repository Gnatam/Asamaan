"""Authentification de démonstration : PBKDF2 + jeton signé HMAC-SHA256.

Pas de dépendance externe. Pour un déploiement réel, remplacer par un
fournisseur d'identité (OIDC) et un stockage persistant des comptes.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .models import AccessRequest, RegisterRequest, Role, User

SECRET = (os.environ.get("ASAMAAN_SECRET") or secrets.token_hex(32)).encode()
TOKEN_TTL = timedelta(hours=8)
DEMO_PASSWORD = os.environ.get("ASAMAAN_DEMO_PASSWORD", "asamaan-demo")
PBKDF2_ROUNDS = 120_000
MAX_FAILED = 5
LOCK_SECONDS = 60


@dataclass
class Account:
    user: User
    salt: bytes
    password_hash: bytes
    motivation: str = ""
    requested_at: datetime | None = None

    @property
    def active(self) -> bool:
        return self.user.status == "active"


def _hash(password: str, salt: bytes) -> bytes:
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt, PBKDF2_ROUNDS)


def _account(uid: str, email: str, name: str, role: Role, title: str) -> Account:
    salt = secrets.token_bytes(16)
    return Account(User(id=uid, email=email, name=name, role=role, title=title), salt, _hash(DEMO_PASSWORD, salt))


ACCOUNTS: dict[str, Account] = {
    a.user.email: a
    for a in (
        _account("u-ops", "operateur@asamaan.space", "Awa Ndiaye", "operator", "Opératrice de veille orbitale"),
        _account("u-ssa", "analyste@asamaan.space", "Moussa Diop", "analyst", "Analyste SSA"),
        _account("u-fds", "ingenieur@asamaan.space", "Fatou Sarr", "engineer", "Ingénieure dynamique du vol"),
        _account("u-dir", "directeur@asamaan.space", "Ibrahima Fall", "director", "Directeur de mission"),
        _account("u-adm", "admin@asamaan.space", "Khady Ba", "admin", "Administratrice système"),
    )
}
_failed: dict[str, list[float]] = {}


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _unb64(data: str) -> bytes:
    return base64.urlsafe_b64decode(data + "=" * (-len(data) % 4))


def create_token(user: User) -> tuple[str, datetime]:
    expires = datetime.now(timezone.utc) + TOKEN_TTL
    body = _b64(json.dumps({"sub": user.email, "role": user.role, "exp": int(expires.timestamp())}).encode())
    signature = _b64(hmac.new(SECRET, body.encode(), hashlib.sha256).digest())
    return f"{body}.{signature}", expires


def verify_token(token: str) -> User | None:
    try:
        body, signature = token.split(".", 1)
        expected = _b64(hmac.new(SECRET, body.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(signature, expected):
            return None
        payload = json.loads(_unb64(body))
        if payload["exp"] < time.time():
            return None
        account = ACCOUNTS.get(payload["sub"])
        return account.user if account and account.active else None
    except (ValueError, KeyError, json.JSONDecodeError):
        return None


ROLE_TITLES: dict[str, str] = {
    "operator": "Opérateur de veille", "analyst": "Analyste SSA", "engineer": "Ingénieur dynamique du vol",
    "director": "Directeur de mission", "admin": "Administrateur",
}


def register(body: RegisterRequest) -> AccessRequest:
    """Crée un compte en attente : il ne peut pas se connecter avant validation par un administrateur."""
    key = body.email.strip().lower()
    if key in ACCOUNTS:
        raise HTTPException(status.HTTP_409_CONFLICT, "Un compte existe déjà avec cette adresse.")
    salt = secrets.token_bytes(16)
    user = User(id=f"u-{secrets.token_hex(4)}", email=key, name=body.name.strip(), role=body.requested_role,
                title=ROLE_TITLES[body.requested_role], status="pending")
    now = datetime.now(timezone.utc)
    ACCOUNTS[key] = Account(user, salt, _hash(body.password, salt), body.motivation.strip(), now)
    return AccessRequest(email=key, name=user.name, requested_role=user.role, motivation=body.motivation.strip(), requested_at=now)


def pending_requests() -> list[AccessRequest]:
    return [AccessRequest(email=a.user.email, name=a.user.name, requested_role=a.user.role,
                          motivation=a.motivation, requested_at=a.requested_at or datetime.now(timezone.utc))
            for a in ACCOUNTS.values() if a.user.status == "pending"]


def decide_request(email: str, approve: bool, role: Role | None = None) -> User:
    account = ACCOUNTS.get(email.strip().lower())
    if account is None or account.user.status != "pending":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Aucune demande en attente pour cette adresse.")
    if approve:
        chosen = role or account.user.role
        account.user = account.user.model_copy(update={"status": "active", "role": chosen, "title": ROLE_TITLES[chosen]})
    else:
        account.user = account.user.model_copy(update={"status": "rejected"})
    return account.user


def authenticate(email: str, password: str) -> User:
    key = email.strip().lower()
    now = time.time()
    recent = [t for t in _failed.get(key, []) if now - t < LOCK_SECONDS]
    if len(recent) >= MAX_FAILED:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Trop de tentatives. Réessayez dans une minute.")
    account = ACCOUNTS.get(key)
    if account is None or not hmac.compare_digest(_hash(password, account.salt), account.password_hash):
        _failed[key] = recent + [now]
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Adresse ou mot de passe incorrect.")
    _failed.pop(key, None)
    if account.user.status == "pending":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Votre demande d’accès attend la validation d’un administrateur.")
    if account.user.status == "rejected":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Votre demande d’accès a été refusée. Contactez l’administrateur.")
    return account.user


_bearer = HTTPBearer(auto_error=False)


def current_user(credentials: HTTPAuthorizationCredentials | None = Depends(_bearer)) -> User:
    user = verify_token(credentials.credentials) if credentials else None
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session absente ou expirée.",
                            headers={"WWW-Authenticate": "Bearer"})
    return user


def require(*roles: Role):
    """Dépendance FastAPI : autorise uniquement les rôles listés."""

    def checker(user: User = Depends(current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Action non autorisée pour votre rôle.")
        return user

    return checker
