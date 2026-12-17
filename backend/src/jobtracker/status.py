from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from .db import utcnow
from .models import Application, Status, StatusEvent

S = Status

# Forward moves only. Skipping steps is fine (Applied -> Offer); going back needs an explicit override.
ALLOWED: dict[Status, frozenset[Status]] = {
    S.saved: frozenset({S.applied, S.rejected}),
    S.applied: frozenset({S.assessment, S.interview, S.offer, S.rejected, S.ghosted}),
    S.assessment: frozenset({S.interview, S.offer, S.rejected, S.ghosted}),
    S.interview: frozenset({S.offer, S.rejected, S.ghosted}),
    S.ghosted: frozenset({S.assessment, S.interview, S.offer, S.rejected}),  # late replies happen
    S.offer: frozenset(),
    S.rejected: frozenset(),
}

GHOSTED_AFTER = timedelta(days=21)
# Statuses where the ball is in the employer's court; silence here is what "ghosted" means.
AWAITING_REPLY = frozenset({S.applied, S.assessment})
# Statuses that count as the employer having replied, for the response rate.
RESPONSES = frozenset({S.assessment, S.interview, S.offer, S.rejected})


class TransitionError(ValueError):
    pass


def can_transition(current: Status, to: Status) -> bool:
    return to in ALLOWED[current]


def change_status(
    db: Session,
    app: Application,
    to: Status,
    *,
    source: str = "manual",
    email_id: int | None = None,
    override: bool = False,
) -> StatusEvent:
    """Stage the status change and its history row together; the caller's single commit writes both."""
    if to == app.current_status:
        raise TransitionError(f"Already {to}")
    if not override and not can_transition(app.current_status, to):
        raise TransitionError(f"Can't move from {app.current_status} to {to} without an override")
    event = StatusEvent(from_status=app.current_status, to_status=to, source=source, email_id=email_id)
    app.status_events.append(event)
    app.current_status = to
    return event


def last_status_change(app: Application) -> datetime | None:
    return max((e.occurred_at for e in app.status_events), default=None)


def is_likely_ghosted(status: Status, last_change: datetime | None, now: datetime | None = None) -> bool:
    if status not in AWAITING_REPLY or last_change is None:
        return False
    return (now or utcnow()) - last_change >= GHOSTED_AFTER
