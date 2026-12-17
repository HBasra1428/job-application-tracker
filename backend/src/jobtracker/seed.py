"""Reset the read-only demo account with sample data: `uv run python -m jobtracker.seed`."""

from datetime import timedelta

from sqlalchemy import delete
from sqlalchemy.orm import Session

from .auth import DEMO_EMAIL, unusable_password_hash
from .db import SessionLocal, utcnow
from .emails import EmailIn, ingest
from .models import Application, Event, EventKind, Status, StatusEvent, User

S = Status

# company, role, location, days since applied, [(status, days ago)...]
SAMPLES = [
    (
        "Shopify",
        "Backend Developer Intern",
        "Remote",
        40,
        [(S.applied, 40), (S.assessment, 33), (S.interview, 25), (S.offer, 6)],
    ),
    ("RBC", "Software Developer Co-op", "Toronto, ON", 35, [(S.applied, 35), (S.interview, 20)]),
    ("Stripe", "Software Engineering Intern", "Toronto, ON", 30, [(S.applied, 30), (S.rejected, 18)]),
    ("Wealthsimple", "Full Stack Co-op", "Remote", 28, [(S.applied, 28)]),
    ("TD Bank", "Data Engineering Co-op", "Toronto, ON", 26, [(S.applied, 26), (S.assessment, 22)]),
    ("Benevity", "Software Developer Intern", "Calgary, AB", 24, [(S.applied, 24), (S.interview, 10)]),
    ("Neo Financial", "Frontend Developer Co-op", "Calgary, AB", 23, [(S.applied, 23), (S.ghosted, 1)]),
    ("Telus", "Cloud Developer Co-op", "Calgary, AB", 15, [(S.applied, 15), (S.rejected, 4)]),
    ("Arcurve", "Software Developer Intern", "Calgary, AB", 9, [(S.applied, 9)]),
    ("Enverus", "Python Developer Co-op", "Calgary, AB", 5, [(S.applied, 5), (S.assessment, 2)]),
    ("Helcim", "Junior Developer Co-op", "Calgary, AB", 3, [(S.applied, 3)]),
    ("Microsoft", "Explore Intern", "Vancouver, BC", 0, [(S.saved, 2)]),
]

PENDING_EMAILS = [
    EmailIn(
        sender="Talent Team <no-reply@us.greenhouse-mail.io>",
        subject="Next steps",
        body="Hi there,\n\nThanks for your time so far. We'd like to invite you to complete a short "
        "online assessment for the Developer role.\n\nBest,\nThe Talent Team",
    ),
    EmailIn(
        sender="Jane Doe <jane.recruits@gmail.com>",
        subject="Quick chat?",
        body="Hi,\n\nI saw your application to Arcurve and would love to chat with you about the "
        "developer intern role. Feel free to book a time that works.\n\nJane",
    ),
]


def seed(db: Session) -> User:
    db.execute(delete(User).where(User.email == DEMO_EMAIL))
    db.flush()
    user = User(email=DEMO_EMAIL, password_hash=unusable_password_hash())
    db.add(user)
    db.flush()
    now = utcnow()
    for company, role, location, applied_days, history in SAMPLES:
        current = history[-1][0]
        app = Application(
            user_id=user.id,
            company=company,
            role=role,
            location=location,
            applied_on=(now - timedelta(days=applied_days)).date() if current != S.saved else None,
            current_status=current,
            posting_url=f"https://careers.example.com/{company.lower().replace(' ', '-')}",
        )
        prev = None
        for status, days_ago in history:
            app.status_events.append(
                StatusEvent(
                    from_status=prev, to_status=status, source="manual", occurred_at=now - timedelta(days=days_ago)
                )
            )
            prev = status
        db.add(app)
        if company == "RBC":
            app.events.append(
                Event(kind=EventKind.interview, at=now + timedelta(days=2, hours=3), notes="Final round, panel")
            )
        if company == "TD Bank":
            app.events.append(Event(kind=EventKind.deadline, at=now + timedelta(days=4), notes="HackerRank OA due"))
        if company == "Microsoft":
            app.events.append(Event(kind=EventKind.deadline, at=now + timedelta(days=6), notes="Posting closes"))
    db.flush()
    for email in PENDING_EMAILS:
        ingest(db, user, email)
    db.commit()
    return user


if __name__ == "__main__":
    with SessionLocal() as session:
        seed(session)
    print(f"Seeded demo account {DEMO_EMAIL}")
