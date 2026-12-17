"""Unit tests for the risky pure logic: status transitions, ghosting, and the email parser."""

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from jobtracker.models import EmailType, Status
from jobtracker.parser import classify, company_score, extract
from jobtracker.status import can_transition, is_likely_ghosted

S = Status
FIXTURES = json.loads((Path(__file__).parent / "fixtures" / "emails.json").read_text())


@pytest.mark.parametrize(
    ("a", "b"),
    [
        (S.saved, S.applied),
        (S.applied, S.offer),
        (S.applied, S.ghosted),
        (S.ghosted, S.interview),
        (S.assessment, S.interview),
        (S.interview, S.rejected),
    ],
)
def test_allowed_transitions(a: Status, b: Status) -> None:
    assert can_transition(a, b)


@pytest.mark.parametrize(
    ("a", "b"),
    [
        (S.offer, S.applied),
        (S.rejected, S.interview),
        (S.interview, S.applied),
        (S.applied, S.saved),
        (S.interview, S.assessment),
        (S.applied, S.applied),
    ],
)
def test_blocked_transitions(a: Status, b: Status) -> None:
    assert not can_transition(a, b)


def test_ghosted_after_21_days() -> None:
    now = datetime(2026, 12, 16, tzinfo=UTC)
    assert not is_likely_ghosted(S.applied, now - timedelta(days=20, hours=23), now)
    assert is_likely_ghosted(S.applied, now - timedelta(days=21), now)
    assert is_likely_ghosted(S.assessment, now - timedelta(days=30), now)
    # Already heard back, or already marked: not "likely ghosted".
    assert not is_likely_ghosted(S.interview, now - timedelta(days=60), now)
    assert not is_likely_ghosted(S.ghosted, now - timedelta(days=60), now)
    assert not is_likely_ghosted(S.applied, None, now)


@pytest.mark.parametrize("fx", FIXTURES, ids=lambda fx: f"{fx['type']}:{fx['subject'][:30]}")
def test_classifies_fixture(fx: dict[str, str]) -> None:
    assert classify(fx["sender"], fx["subject"], fx["body"]).type == fx["type"]


@pytest.mark.parametrize("fx", [f for f in FIXTURES if f["company"]], ids=lambda fx: fx["subject"][:30])
def test_matches_fixture_company(fx: dict[str, str]) -> None:
    assert company_score(fx["company"], fx["sender"], fx["subject"], fx["body"]) >= 0.85
    # ...and doesn't confuse it with an unrelated company.
    assert company_score("Zebra Robotics", fx["sender"], fx["subject"], fx["body"]) < 0.6


@pytest.mark.parametrize("fx", [f for f in FIXTURES if f["company"]], ids=lambda fx: fx["subject"][:30])
def test_extracts_company(fx: dict[str, str]) -> None:
    guess = extract(fx["sender"], fx["subject"], fx["body"])
    assert (guess.company or "").lower() == fx["company"].lower()


def test_short_company_names_need_a_whole_word() -> None:
    # "Ion" appears inside "application" but this email is not from Ion.
    assert company_score("Ion", "Jobs <no-reply@greenhouse.io>", "Your application", "Thanks for applying") < 0.6


def test_confident_scores() -> None:
    clear = classify("Stripe <no-reply@greenhouse.io>", "Thank you for applying to Stripe", "Thanks for applying!")
    vague = classify("someone@gmail.com", "hello", "we'd like to chat with you sometime")
    assert clear.type == EmailType.confirmation and clear.score >= 0.85
    assert vague.score < clear.score


def test_generic_sender_is_not_a_company() -> None:
    guess = extract("Talent Team <no-reply@us.greenhouse-mail.io>", "Next steps", "Please do the assessment.")
    assert guess.company is None
