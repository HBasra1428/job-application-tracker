from datetime import date, datetime
from enum import StrEnum

from sqlalchemy import Enum, Float, ForeignKey, Index, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base, UTCDateTime, utcnow


class Status(StrEnum):
    saved = "saved"
    applied = "applied"
    assessment = "assessment"
    interview = "interview"
    offer = "offer"
    rejected = "rejected"
    ghosted = "ghosted"


class EmailType(StrEnum):
    confirmation = "confirmation"
    assessment = "assessment"
    interview = "interview"
    rejection = "rejection"
    offer = "offer"
    not_job = "not_job"


class ReviewState(StrEnum):
    pending = "pending"  # waiting in the review queue
    auto_applied = "auto_applied"  # confident enough to change data on its own
    confirmed = "confirmed"  # a human confirmed or corrected it
    dismissed = "dismissed"  # a human threw it away
    ignored = "ignored"  # classified as not job-related, changed nothing


class EventKind(StrEnum):
    deadline = "deadline"
    interview = "interview"


def _enum(e: type[StrEnum]) -> Enum:
    # VARCHAR + CHECK constraint: a real constraint on both Postgres and SQLite, no native type to migrate.
    return Enum(e, name=None, native_enum=False, length=20, create_constraint=True, validate_strings=True)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(320), unique=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class Application(Base):
    __tablename__ = "applications"
    __table_args__ = (Index("ix_applications_user_status", "user_id", "current_status"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    company: Mapped[str] = mapped_column(String(200))
    role: Mapped[str] = mapped_column(String(200))
    posting_url: Mapped[str | None] = mapped_column(String(2000))
    location: Mapped[str | None] = mapped_column(String(200))
    applied_on: Mapped[date | None]
    current_status: Mapped[Status] = mapped_column(_enum(Status))
    notes: Mapped[str | None] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)

    status_events: Mapped[list["StatusEvent"]] = relationship(
        back_populates="application",
        cascade="all, delete-orphan",
        order_by="StatusEvent.occurred_at",
    )
    events: Mapped[list["Event"]] = relationship(
        back_populates="application", cascade="all, delete-orphan", order_by="Event.at"
    )


class StatusEvent(Base):
    """Append-only: rows are only ever inserted (deleting the application removes its history)."""

    __tablename__ = "status_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[int] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), index=True)
    from_status: Mapped[Status | None] = mapped_column(_enum(Status))
    to_status: Mapped[Status] = mapped_column(_enum(Status))
    source: Mapped[str] = mapped_column(String(10))  # "manual" | "email"
    email_id: Mapped[int | None] = mapped_column(ForeignKey("emails.id", ondelete="SET NULL"))
    occurred_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)

    application: Mapped[Application] = relationship(back_populates="status_events")


class Email(Base):
    __tablename__ = "emails"
    # Gmail message IDs are per mailbox, so uniqueness is per user. Re-polling or re-pasting is a no-op.
    __table_args__ = (UniqueConstraint("user_id", "message_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    message_id: Mapped[str] = mapped_column(String(255))
    sender: Mapped[str] = mapped_column(String(500))
    subject: Mapped[str] = mapped_column(String(1000))
    body: Mapped[str] = mapped_column(Text)
    received_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    parsed_type: Mapped[EmailType] = mapped_column(_enum(EmailType))
    confidence: Mapped[float] = mapped_column(Float)
    matched_application_id: Mapped[int | None] = mapped_column(ForeignKey("applications.id", ondelete="SET NULL"))
    review_state: Mapped[ReviewState] = mapped_column(_enum(ReviewState))


class Event(Base):
    __tablename__ = "events"

    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[int] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), index=True)
    kind: Mapped[EventKind] = mapped_column(_enum(EventKind))
    at: Mapped[datetime] = mapped_column(UTCDateTime)
    notes: Mapped[str | None] = mapped_column(Text)

    application: Mapped[Application] = relationship(back_populates="events")
