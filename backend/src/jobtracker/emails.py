import hashlib
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from .applications import ApplicationIn, new_application, owned_app
from .auth import CurrentUser, WritableUser
from .db import get_db, utcnow
from .models import Application, Email, EmailType, ReviewState, Status, User
from .parser import TYPE_TO_STATUS, classify, company_score, extract
from .status import TransitionError, change_status

router = APIRouter(prefix="/api/emails", tags=["emails"])
DB = Annotated[Session, Depends(get_db)]

AUTO_APPLY_THRESHOLD = 0.85
MATCH_THRESHOLD = 0.6
OPEN = [Status.saved, Status.applied, Status.assessment, Status.interview, Status.ghosted]


class EmailIn(BaseModel):
    sender: str = Field(min_length=3, max_length=500)
    subject: str = Field(max_length=1000)
    body: str = Field(max_length=100_000)
    received_at: datetime | None = None
    message_id: str | None = Field(None, max_length=255)  # Gmail's id; pasted emails get a content hash


class Suggestion(BaseModel):
    company: str | None
    role: str | None


class EmailOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    sender: str
    subject: str
    body: str
    received_at: datetime
    parsed_type: EmailType
    confidence: float
    matched_application_id: int | None
    review_state: ReviewState
    suggestion: Suggestion
    duplicate: bool = False


class Resolution(BaseModel):
    parsed_type: EmailType
    application_id: int | None = None  # None with a company = create a new application
    company: str | None = Field(None, max_length=200)
    role: str | None = Field(None, max_length=200)
    override: bool = False


def to_out(email: Email, duplicate: bool = False) -> EmailOut:
    guess = extract(email.sender, email.subject, email.body)
    return EmailOut.model_validate(
        {
            **{k: getattr(email, k) for k in EmailOut.model_fields if hasattr(email, k)},
            "suggestion": Suggestion(company=guess.company, role=guess.role),
            "duplicate": duplicate,
        }
    )


def best_match(apps: list[Application], email: EmailIn) -> tuple[Application | None, float]:
    scored = sorted(
        ((company_score(a.company, email.sender, email.subject, email.body), a) for a in apps),
        key=lambda pair: (pair[0], pair[1].updated_at),
        reverse=True,
    )
    if not scored or scored[0][0] < MATCH_THRESHOLD:
        return None, 0.0
    score, app = scored[0]
    if len(scored) > 1 and scored[1][0] == score:
        score *= 0.7  # e.g. two roles at the same company: can't tell which one, so ask a human
    return app, score


def ingest(db: Session, user: User, data: EmailIn) -> tuple[Email, bool]:
    """Classify, match and (only when confident) apply one email. Idempotent per message id."""
    message_id = data.message_id or hashlib.sha256(f"{data.sender}\n{data.subject}\n{data.body}".encode()).hexdigest()
    existing = db.scalar(select(Email).where(Email.user_id == user.id, Email.message_id == message_id))
    if existing:
        return existing, True

    cls = classify(data.sender, data.subject, data.body)
    email = Email(
        user_id=user.id,
        message_id=message_id,
        sender=data.sender,
        subject=data.subject,
        body=data.body,
        received_at=data.received_at or utcnow(),
        parsed_type=cls.type,
        confidence=0.0,
        review_state=ReviewState.pending,
    )
    db.add(email)
    if cls.type == EmailType.not_job:
        email.confidence, email.review_state = cls.score, ReviewState.ignored
        return email, False

    db.flush()  # need email.id for the status event
    # A confirmation is for something you just applied to; other emails are about an open application.
    candidates = [Status.saved, Status.applied] if cls.type == EmailType.confirmation else OPEN
    apps = list(
        db.scalars(
            select(Application)
            .where(Application.user_id == user.id, Application.current_status.in_(candidates))
            .options(selectinload(Application.status_events))
        )
    )
    app, match = best_match(apps, data)
    to_status = TYPE_TO_STATUS[cls.type]

    if app is not None:
        email.matched_application_id = app.id
        email.confidence = round(cls.score * match, 3)
        if email.confidence >= AUTO_APPLY_THRESHOLD:
            if app.current_status == to_status:
                email.review_state = ReviewState.auto_applied  # e.g. a duplicate confirmation: nothing to change
            else:
                try:
                    change_status(db, app, to_status, source="email", email_id=email.id)
                    email.review_state = ReviewState.auto_applied
                except TransitionError:
                    pass  # confident, but the move isn't allowed: leave it for a human
    elif cls.type == EmailType.confirmation:
        guess = extract(data.sender, data.subject, data.body)
        email.confidence = round(cls.score * guess.company_score, 3)
        if guess.company and email.confidence >= AUTO_APPLY_THRESHOLD:
            fields = ApplicationIn(
                company=guess.company[:200],
                role=(guess.role or "Unknown role")[:200],
                applied_on=email.received_at.date(),
            )
            new = new_application(user, fields, Status.applied, source="email", email_id=email.id)
            db.add(new)
            db.flush()
            email.matched_application_id = new.id
            email.review_state = ReviewState.auto_applied
    else:
        email.confidence = round(cls.score * 0.5, 3)  # an update for an application we can't find
    return email, False


@router.post("", status_code=201)
def ingest_email(body: EmailIn, db: DB, user: WritableUser) -> EmailOut:
    email, duplicate = ingest(db, user, body)
    try:
        db.commit()
    except IntegrityError:  # the same email arrived twice at once; the other request stored it
        db.rollback()
        email, duplicate = ingest(db, user, body)
    return to_out(email, duplicate)


@router.get("")
def list_emails(db: DB, user: CurrentUser, review_state: ReviewState | None = None) -> list[EmailOut]:
    stmt = select(Email).where(Email.user_id == user.id).order_by(Email.received_at.desc())
    if review_state:
        stmt = stmt.where(Email.review_state == review_state)
    return [to_out(e) for e in db.scalars(stmt.limit(200))]


def _pending(db: Session, user: User, email_id: int) -> Email:
    email = db.scalar(select(Email).where(Email.id == email_id, Email.user_id == user.id))
    if email is None:
        raise HTTPException(404, "Email not found")
    if email.review_state != ReviewState.pending:
        raise HTTPException(409, "This email was already handled")
    return email


@router.post("/{email_id}/confirm")
def confirm(email_id: int, body: Resolution, db: DB, user: WritableUser) -> EmailOut:
    """The human's answer from the review queue: confirm or correct the parser's guess."""
    email = _pending(db, user, email_id)
    email.parsed_type = body.parsed_type
    if body.parsed_type == EmailType.not_job:
        email.review_state = ReviewState.dismissed
        db.commit()
        return to_out(email)

    to_status = TYPE_TO_STATUS[body.parsed_type]
    if body.application_id is not None:
        app = owned_app(db, user, body.application_id)
        if app.current_status != to_status:
            try:
                change_status(db, app, to_status, source="email", email_id=email.id, override=body.override)
            except TransitionError as e:
                raise HTTPException(409, str(e)) from None
    elif body.company and body.company.strip():
        fields = ApplicationIn(
            company=body.company.strip(),
            role=(body.role or "").strip() or "Unknown role",
            applied_on=email.received_at.date(),
        )
        app = new_application(user, fields, to_status, source="email", email_id=email.id)
        db.add(app)
        db.flush()
    else:
        raise HTTPException(422, "Pick an application or give a company name for a new one")

    email.matched_application_id = app.id
    email.confidence = 1.0
    email.review_state = ReviewState.confirmed
    db.commit()
    return to_out(email)


@router.post("/{email_id}/dismiss")
def dismiss(email_id: int, db: DB, user: WritableUser) -> EmailOut:
    email = _pending(db, user, email_id)
    email.review_state = ReviewState.dismissed
    db.commit()
    return to_out(email)
