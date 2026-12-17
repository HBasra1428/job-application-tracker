from datetime import date, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, HttpUrl
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from .auth import CurrentUser, WritableUser
from .db import get_db, utcnow
from .models import Application, Event, EventKind, Status, StatusEvent, User
from .status import (
    ALLOWED,
    RESPONSES,
    TransitionError,
    change_status,
    is_likely_ghosted,
    last_status_change,
)

router = APIRouter(prefix="/api", tags=["applications"])
DB = Annotated[Session, Depends(get_db)]


class ApplicationIn(BaseModel):
    company: str = Field(min_length=1, max_length=200)
    role: str = Field(min_length=1, max_length=200)
    posting_url: HttpUrl | None = None
    location: str | None = Field(None, max_length=200)
    applied_on: date | None = None
    notes: str | None = Field(None, max_length=10_000)


class ApplicationCreate(ApplicationIn):
    status: Status = Status.applied


class ApplicationPatch(BaseModel):
    company: str | None = Field(None, min_length=1, max_length=200)
    role: str | None = Field(None, min_length=1, max_length=200)
    posting_url: HttpUrl | None = None
    location: str | None = Field(None, max_length=200)
    applied_on: date | None = None
    notes: str | None = Field(None, max_length=10_000)


class StatusChange(BaseModel):
    to_status: Status
    override: bool = False


class EventIn(BaseModel):
    kind: EventKind
    at: datetime
    notes: str | None = Field(None, max_length=2000)


class StatusEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    from_status: Status | None
    to_status: Status
    source: str
    email_id: int | None
    occurred_at: datetime


class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    application_id: int
    kind: EventKind
    at: datetime
    notes: str | None


class ApplicationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    company: str
    role: str
    posting_url: str | None
    location: str | None
    applied_on: date | None
    current_status: Status
    notes: str | None
    updated_at: datetime
    last_status_change: datetime | None
    likely_ghosted: bool


class ApplicationDetail(ApplicationOut):
    status_events: list[StatusEventOut]
    events: list[EventOut]
    allowed_transitions: list[Status]


class UpcomingOut(EventOut):
    company: str
    role: str


class Dashboard(BaseModel):
    total: int
    counts: dict[Status, int]
    response_rate: float | None
    likely_ghosted: list[ApplicationOut]
    upcoming: list[UpcomingOut]


def to_out(app: Application) -> ApplicationOut:
    last = last_status_change(app)
    return ApplicationOut.model_validate(
        {
            **{k: getattr(app, k) for k in ApplicationOut.model_fields if hasattr(app, k)},
            "last_status_change": last,
            "likely_ghosted": is_likely_ghosted(app.current_status, last),
        }
    )


def to_detail(app: Application) -> ApplicationDetail:
    return ApplicationDetail(
        **to_out(app).model_dump(),
        status_events=[StatusEventOut.model_validate(e) for e in app.status_events],
        events=[EventOut.model_validate(e) for e in app.events],
        allowed_transitions=sorted(ALLOWED[app.current_status]),
    )


def owned_app(db: Session, user: User, app_id: int) -> Application:
    """Every lookup goes through user_id, so another user's id is just a 404."""
    app = db.scalar(
        select(Application)
        .where(Application.id == app_id, Application.user_id == user.id)
        .options(selectinload(Application.status_events), selectinload(Application.events))
    )
    if app is None:
        raise HTTPException(404, "Application not found")
    return app


def new_application(
    user: User, data: ApplicationIn, status: Status, source: str = "manual", email_id: int | None = None
) -> Application:
    fields = data.model_dump()
    fields["posting_url"] = str(data.posting_url) if data.posting_url else None
    app = Application(user_id=user.id, current_status=status, **fields)
    app.status_events.append(StatusEvent(from_status=None, to_status=status, source=source, email_id=email_id))
    return app


@router.get("/applications")
def list_applications(
    db: DB,
    user: CurrentUser,
    q: str | None = None,
    status: Annotated[list[Status] | None, Query()] = None,
    applied_from: date | None = None,
    applied_to: date | None = None,
) -> list[ApplicationOut]:
    stmt = (
        select(Application)
        .where(Application.user_id == user.id)
        .options(selectinload(Application.status_events))
        .order_by(Application.updated_at.desc())
    )
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(Application.company.ilike(like), Application.role.ilike(like)))
    if status:
        stmt = stmt.where(Application.current_status.in_(status))
    if applied_from:
        stmt = stmt.where(Application.applied_on >= applied_from)
    if applied_to:
        stmt = stmt.where(Application.applied_on <= applied_to)
    return [to_out(a) for a in db.scalars(stmt)]


@router.post("/applications", status_code=201)
def create_application(body: ApplicationCreate, db: DB, user: WritableUser) -> ApplicationDetail:
    app = new_application(user, ApplicationIn.model_validate(body.model_dump()), body.status)
    db.add(app)
    db.commit()
    return to_detail(app)


@router.get("/applications/{app_id}")
def get_application(app_id: int, db: DB, user: CurrentUser) -> ApplicationDetail:
    return to_detail(owned_app(db, user, app_id))


@router.patch("/applications/{app_id}")
def update_application(app_id: int, body: ApplicationPatch, db: DB, user: WritableUser) -> ApplicationDetail:
    app = owned_app(db, user, app_id)
    for key, value in body.model_dump(exclude_unset=True).items():
        if key in ("company", "role") and value is None:
            raise HTTPException(422, f"{key} can't be empty")
        setattr(app, key, str(value) if key == "posting_url" and value else value)
    db.commit()
    return to_detail(app)


@router.delete("/applications/{app_id}", status_code=204)
def delete_application(app_id: int, db: DB, user: WritableUser) -> None:
    db.delete(owned_app(db, user, app_id))
    db.commit()


@router.post("/applications/{app_id}/status")
def set_status(app_id: int, body: StatusChange, db: DB, user: WritableUser) -> ApplicationDetail:
    app = owned_app(db, user, app_id)
    try:
        change_status(db, app, body.to_status, override=body.override)
    except TransitionError as e:
        raise HTTPException(409, str(e)) from None
    db.commit()
    return to_detail(app)


@router.post("/applications/{app_id}/events", status_code=201)
def add_event(app_id: int, body: EventIn, db: DB, user: WritableUser) -> ApplicationDetail:
    app = owned_app(db, user, app_id)
    app.events.append(Event(**body.model_dump()))
    db.commit()
    db.refresh(app)  # re-sort events by time
    return to_detail(app)


@router.delete("/events/{event_id}", status_code=204)
def delete_event(event_id: int, db: DB, user: WritableUser) -> None:
    event = db.scalar(select(Event).join(Application).where(Event.id == event_id, Application.user_id == user.id))
    if event is None:
        raise HTTPException(404, "Event not found")
    db.delete(event)
    db.commit()


@router.get("/dashboard")
def dashboard(db: DB, user: CurrentUser) -> Dashboard:
    mine = Application.user_id == user.id
    counts = {s: 0 for s in Status}
    for status, n in db.execute(
        select(Application.current_status, func.count()).where(mine).group_by(Application.current_status)
    ):
        counts[status] = n
    total = sum(counts.values())

    # Response rate = applications the employer ever replied to / applications actually sent.
    # Uses the history table, so Applied -> Ghosted -> Interview still counts as a reply.
    sent = total - counts[Status.saved]
    replied = db.scalar(
        select(func.count(func.distinct(StatusEvent.application_id)))
        .join(Application)
        .where(mine, StatusEvent.to_status.in_(RESPONSES))
    )
    awaiting = db.scalars(
        select(Application)
        .where(mine, Application.current_status.in_([Status.applied, Status.assessment]))
        .options(selectinload(Application.status_events))
    )
    now = utcnow()
    upcoming = db.execute(
        select(Event, Application.company, Application.role)
        .join(Application)
        .where(mine, Event.at >= now, Event.at < now + timedelta(days=7))
        .order_by(Event.at)
    )
    return Dashboard(
        total=total,
        counts=counts,
        response_rate=round((replied or 0) / sent, 3) if sent else None,
        likely_ghosted=[o for o in map(to_out, awaiting) if o.likely_ghosted],
        upcoming=[UpcomingOut(**EventOut.model_validate(e).model_dump(), company=c, role=r) for e, c, r in upcoming],
    )
