import os
import tempfile
from collections.abc import Iterator

# Tests never touch DATABASE_URL (it may point at a real database). CI sets TEST_DATABASE_URL to a throwaway Postgres.
os.environ["DATABASE_URL"] = os.environ.get(
    "TEST_DATABASE_URL", f"sqlite:///{tempfile.gettempdir()}/jobtracker-test.db"
)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from jobtracker.db import Base, engine  # noqa: E402
from jobtracker.main import app  # noqa: E402


@pytest.fixture(autouse=True)
def fresh_db() -> Iterator[None]:
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield


def make_client(email: str = "a@example.com") -> TestClient:
    client = TestClient(app)
    r = client.post("/api/auth/signup", json={"email": email, "password": "correct-horse"})
    assert r.status_code == 201, r.text
    return client


@pytest.fixture
def client() -> TestClient:
    return make_client()
