"""API tests: auth, per-user isolation, status history, dashboard and the email pipeline."""

from datetime import timedelta

from fastapi.testclient import TestClient
from sqlalchemy import select, update

from jobtracker.db import SessionLocal, utcnow
from jobtracker.main import app
from jobtracker.models import Application, StatusEvent
from jobtracker.seed import seed

from .conftest import make_client


def add(client: TestClient, **fields: object) -> dict:
    r = client.post("/api/applications", json={"company": "Shopify", "role": "Dev Intern", **fields})
    assert r.status_code == 201, r.text
    return r.json()


def backdate(app_id: int, days: int) -> None:
    with SessionLocal() as db:
        db.execute(
            update(StatusEvent)
            .where(StatusEvent.application_id == app_id)
            .values(occurred_at=utcnow() - timedelta(days=days))
        )
        db.commit()


def test_auth_flow() -> None:
    client = TestClient(app)
    assert client.get("/api/auth/me").status_code == 401
    assert client.post("/api/auth/signup", json={"email": "x@example.com", "password": "short"}).status_code == 422
    assert client.post("/api/auth/signup", json={"email": "X@example.com", "password": "longenough"}).status_code == 201
    assert client.get("/api/auth/me").json()["email"] == "x@example.com"
    assert client.post("/api/auth/signup", json={"email": "x@example.com", "password": "longenough"}).status_code == 409
    client.post("/api/auth/logout")
    assert client.get("/api/auth/me").status_code == 401
    assert client.post("/api/auth/login", json={"email": "x@example.com", "password": "wrongpass"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "x@example.com", "password": "longenough"}).status_code == 200
    assert client.get("/api/auth/me").status_code == 200


def test_password_is_hashed_with_argon2(client: TestClient) -> None:
    from jobtracker.models import User

    with SessionLocal() as db:
        user = db.scalars(select(User)).one()
    assert user.password_hash.startswith("$argon2") and "correct-horse" not in user.password_hash


def test_user_a_cannot_see_or_touch_user_b_data() -> None:
    a, b = make_client("a@example.com"), make_client("b@example.com")
    app_id = add(a)["id"]
    event_id = a.post(
        f"/api/applications/{app_id}/events", json={"kind": "deadline", "at": "2030-01-01T00:00:00Z"}
    ).json()["events"][0]["id"]
    a.post("/api/emails", json={"sender": "x@gmail.com", "subject": "hi", "body": "chat with you?"})

    assert b.get("/api/applications").json() == []
    assert b.get(f"/api/applications/{app_id}").status_code == 404
    assert b.patch(f"/api/applications/{app_id}", json={"notes": "mine now"}).status_code == 404
    assert b.post(f"/api/applications/{app_id}/status", json={"to_status": "offer"}).status_code == 404
    assert (
        b.post(
            f"/api/applications/{app_id}/events", json={"kind": "deadline", "at": "2030-01-01T00:00:00Z"}
        ).status_code
        == 404
    )
    assert b.delete(f"/api/events/{event_id}").status_code == 404
    assert b.delete(f"/api/applications/{app_id}").status_code == 404
    assert b.get("/api/dashboard").json()["total"] == 0
    assert b.get("/api/emails").json() == []
    email_id = a.get("/api/emails").json()[0]["id"]
    assert b.post(f"/api/emails/{email_id}/dismiss").status_code == 404
    # B also can't attach one of their emails to A's application.
    b_email = b.post("/api/emails", json={"sender": "y@gmail.com", "subject": "hi", "body": "chat with you?"}).json()
    r = b.post(f"/api/emails/{b_email['id']}/confirm", json={"parsed_type": "interview", "application_id": app_id})
    assert r.status_code == 404
    assert a.get(f"/api/applications/{app_id}").json()["current_status"] == "applied"


def test_crud_and_validation(client: TestClient) -> None:
    app = add(client, posting_url="https://jobs.example.com/1", applied_on="2026-12-01", location="Calgary")
    assert app["current_status"] == "applied"
    assert client.post("/api/applications", json={"company": "", "role": "x"}).status_code == 422
    assert (
        client.post("/api/applications", json={"company": "A", "role": "x", "posting_url": "not a url"}).status_code
        == 422
    )

    r = client.patch(f"/api/applications/{app['id']}", json={"notes": "Referred by Sam", "company": "Shopify Inc"})
    assert r.json()["notes"] == "Referred by Sam" and r.json()["company"] == "Shopify Inc"
    assert client.patch(f"/api/applications/{app['id']}", json={"company": None}).status_code == 422

    assert client.delete(f"/api/applications/{app['id']}").status_code == 204
    assert client.get(f"/api/applications/{app['id']}").status_code == 404


def test_status_changes_are_validated_and_recorded(client: TestClient) -> None:
    app_id = add(client)["id"]
    r = client.post(f"/api/applications/{app_id}/status", json={"to_status": "interview"})
    assert r.status_code == 200
    r = client.post(f"/api/applications/{app_id}/status", json={"to_status": "offer"})
    assert r.json()["allowed_transitions"] == []

    blocked = client.post(f"/api/applications/{app_id}/status", json={"to_status": "applied"})
    assert blocked.status_code == 409
    forced = client.post(f"/api/applications/{app_id}/status", json={"to_status": "applied", "override": True})
    assert forced.status_code == 200

    history = [(e["from_status"], e["to_status"]) for e in forced.json()["status_events"]]
    assert history == [(None, "applied"), ("applied", "interview"), ("interview", "offer"), ("offer", "applied")]
    # current_status always equals the latest history row
    with SessionLocal() as db:
        app = db.get(Application, app_id)
        assert app is not None and app.current_status == app.status_events[-1].to_status


def test_filters_and_search(client: TestClient) -> None:
    add(client, company="Shopify", role="Backend", applied_on="2026-11-01")
    add(client, company="RBC", role="Data Co-op", applied_on="2026-12-01")
    rejected = add(client, company="Stripe", role="Backend", applied_on="2026-12-10")
    client.post(f"/api/applications/{rejected['id']}/status", json={"to_status": "rejected"})

    def names(**params: object) -> set[str]:
        return {a["company"] for a in client.get("/api/applications", params=params).json()}

    assert names(q="shop") == {"Shopify"}
    assert names(q="backend") == {"Shopify", "Stripe"}
    assert names(status="rejected") == {"Stripe"}
    assert names(status=["applied", "rejected"]) == {"Shopify", "RBC", "Stripe"}
    assert names(applied_from="2026-11-15") == {"RBC", "Stripe"}
    assert names(applied_from="2026-11-15", applied_to="2026-12-05") == {"RBC"}


def test_dashboard(client: TestClient) -> None:
    stale = add(client, company="Old Co")["id"]
    backdate(stale, 22)
    fresh = add(client, company="New Co")["id"]
    replied = add(client, company="Replied Co")["id"]
    client.post(f"/api/applications/{replied}/status", json={"to_status": "ghosted"})
    client.post(f"/api/applications/{replied}/status", json={"to_status": "interview"})
    add(client, company="Saved Co", status="saved")
    soon = (utcnow() + timedelta(days=2)).isoformat()
    later = (utcnow() + timedelta(days=9)).isoformat()
    client.post(f"/api/applications/{fresh}/events", json={"kind": "interview", "at": soon, "notes": "Round 1"})
    client.post(f"/api/applications/{fresh}/events", json={"kind": "deadline", "at": later})

    d = client.get("/api/dashboard").json()
    assert d["total"] == 4
    assert d["counts"]["applied"] == 2 and d["counts"]["interview"] == 1 and d["counts"]["saved"] == 1
    assert d["response_rate"] == round(1 / 3, 3)  # saved doesn't count as sent; ghosted->interview counts as a reply
    assert [a["company"] for a in d["likely_ghosted"]] == ["Old Co"]
    assert [(e["company"], e["notes"]) for e in d["upcoming"]] == [("New Co", "Round 1")]


CONFIRMATION = {
    "sender": "Stripe Recruiting <no-reply@us.greenhouse-mail.io>",
    "subject": "Thanks for your application to Stripe",
    "body": "We have received your application for the Software Engineering Intern position.",
}


def test_confident_confirmation_creates_application_once(client: TestClient) -> None:
    r = client.post("/api/emails", json=CONFIRMATION)
    email = r.json()
    assert email["review_state"] == "auto_applied" and email["parsed_type"] == "confirmation"
    app = client.get(f"/api/applications/{email['matched_application_id']}").json()
    assert (app["company"], app["role"], app["current_status"]) == ("Stripe", "Software Engineering Intern", "applied")
    assert app["status_events"][0]["source"] == "email"

    again = client.post("/api/emails", json=CONFIRMATION).json()
    assert again["duplicate"] and again["id"] == email["id"]
    assert len(client.get("/api/applications").json()) == 1


def test_confident_rejection_updates_matched_application(client: TestClient) -> None:
    stripe = add(client, company="Stripe")["id"]
    add(client, company="Shopify")
    email = client.post(
        "/api/emails",
        json={
            "sender": "Stripe Recruiting <no-reply@greenhouse.io>",
            "subject": "Update on your Stripe application",
            "body": "Unfortunately, we have decided not to move forward with your application.",
        },
    ).json()
    assert email["review_state"] == "auto_applied" and email["matched_application_id"] == stripe
    app = client.get(f"/api/applications/{stripe}").json()
    assert app["current_status"] == "rejected"
    assert app["status_events"][-1]["email_id"] == email["id"]


def test_unsure_email_waits_for_review_then_confirm(client: TestClient) -> None:
    arcurve = add(client, company="Arcurve")["id"]
    email = client.post(
        "/api/emails",
        json={
            "sender": "Jane <jane.recruits@gmail.com>",
            "subject": "Quick chat?",
            "body": "I saw your application to Arcurve and would love to chat with you.",
        },
    ).json()
    assert email["review_state"] == "pending" and email["confidence"] < 0.85
    # nothing changed silently
    assert client.get(f"/api/applications/{arcurve}").json()["current_status"] == "applied"
    assert [e["id"] for e in client.get("/api/emails", params={"review_state": "pending"}).json()] == [email["id"]]

    r = client.post(f"/api/emails/{email['id']}/confirm", json={"parsed_type": "interview", "application_id": arcurve})
    assert r.json()["review_state"] == "confirmed"
    assert client.get(f"/api/applications/{arcurve}").json()["current_status"] == "interview"
    assert (
        client.post(
            f"/api/emails/{email['id']}/confirm", json={"parsed_type": "interview", "application_id": arcurve}
        ).status_code
        == 409
    )


def test_review_can_create_new_application_or_dismiss(client: TestClient) -> None:
    unsure = {
        "sender": "Talent <no-reply@greenhouse.io>",
        "subject": "Next steps",
        "body": "Please complete the online assessment.",
    }
    email = client.post("/api/emails", json=unsure).json()
    assert email["review_state"] == "pending"
    r = client.post(
        f"/api/emails/{email['id']}/confirm", json={"parsed_type": "assessment", "company": "Figma", "role": "Intern"}
    )
    app = client.get(f"/api/applications/{r.json()['matched_application_id']}").json()
    assert (app["company"], app["current_status"]) == ("Figma", "assessment")

    other = client.post("/api/emails", json={**unsure, "body": "Please complete the coding challenge."}).json()
    assert client.post(f"/api/emails/{other['id']}/dismiss").json()["review_state"] == "dismissed"


def test_not_job_email_is_ignored(client: TestClient) -> None:
    email = client.post(
        "/api/emails", json={"sender": "shop@amazon.ca", "subject": "Your package shipped", "body": "Arrives Thursday"}
    ).json()
    assert email["review_state"] == "ignored" and email["parsed_type"] == "not_job"
    assert client.get("/api/applications").json() == []


def test_demo_account_is_read_only() -> None:
    with SessionLocal() as db:
        seed(db)
    demo = TestClient(app)
    assert demo.post("/api/auth/demo").json()["is_demo"] is True
    apps = demo.get("/api/applications").json()
    assert len(apps) >= 10
    assert demo.get("/api/dashboard").json()["upcoming"]
    assert demo.post("/api/applications", json={"company": "x", "role": "y"}).status_code == 403
    assert demo.post(f"/api/applications/{apps[0]['id']}/status", json={"to_status": "rejected"}).status_code == 403
    assert len(demo.get("/api/emails", params={"review_state": "pending"}).json()) == 2
