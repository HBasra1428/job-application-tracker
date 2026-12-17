import os
import secrets
from datetime import timedelta
from typing import Annotated

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, Cookie, Depends, HTTPException, Response
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .db import get_db, utcnow
from .models import User

JWT_SECRET = os.environ.get("JWT_SECRET", "dev-only-insecure-secret-set-JWT_SECRET-in-prod")
COOKIE_SECURE = os.environ.get("COOKIE_SECURE", "false").lower() == "true"
DEMO_EMAIL = os.environ.get("DEMO_EMAIL", "demo@jobtracker.dev")
COOKIE = "session"
SESSION_TTL = timedelta(days=7)

hasher = PasswordHasher()
router = APIRouter(prefix="/api/auth", tags=["auth"])
DB = Annotated[Session, Depends(get_db)]


class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class UserOut(BaseModel):
    id: int
    email: str
    is_demo: bool


def _out(user: User) -> UserOut:
    return UserOut(id=user.id, email=user.email, is_demo=user.email == DEMO_EMAIL)


def _start_session(response: Response, user: User) -> UserOut:
    token = jwt.encode({"sub": str(user.id), "exp": utcnow() + SESSION_TTL}, JWT_SECRET, "HS256")
    response.set_cookie(
        COOKIE,
        token,
        max_age=int(SESSION_TTL.total_seconds()),
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="lax",  # frontend and API share an origin, so Lax also blocks cross-site POSTs
    )
    return _out(user)


def current_user(db: DB, session: Annotated[str | None, Cookie()] = None) -> User:
    if not session:
        raise HTTPException(401, "Not logged in")
    try:
        user_id = int(jwt.decode(session, JWT_SECRET, ["HS256"])["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise HTTPException(401, "Session expired") from None
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(401, "Not logged in")
    return user


def writable_user(user: Annotated[User, Depends(current_user)]) -> User:
    if user.email == DEMO_EMAIL:
        raise HTTPException(403, "The demo account is read-only. Sign up to track your own applications.")
    return user


CurrentUser = Annotated[User, Depends(current_user)]
WritableUser = Annotated[User, Depends(writable_user)]


@router.post("/signup", status_code=201)
def signup(body: Credentials, response: Response, db: DB) -> UserOut:
    user = User(email=body.email.lower(), password_hash=hasher.hash(body.password))
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        raise HTTPException(409, "An account with that email already exists") from None
    return _start_session(response, user)


@router.post("/login")
def login(body: Credentials, response: Response, db: DB) -> UserOut:
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    try:
        if user is None or user.email == DEMO_EMAIL:
            raise VerifyMismatchError
        hasher.verify(user.password_hash, body.password)
    except VerifyMismatchError:
        raise HTTPException(401, "Wrong email or password") from None
    return _start_session(response, user)


@router.post("/demo")
def demo_login(response: Response, db: DB) -> UserOut:
    user = db.scalar(select(User).where(User.email == DEMO_EMAIL))
    if user is None:
        raise HTTPException(404, "No demo account on this server")
    return _start_session(response, user)


@router.post("/logout", status_code=204)
def logout(response: Response) -> None:
    response.delete_cookie(COOKIE)


@router.get("/me")
def me(user: CurrentUser) -> UserOut:
    return _out(user)


def unusable_password_hash() -> str:
    return hasher.hash(secrets.token_urlsafe(32))
