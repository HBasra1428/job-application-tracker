# Job application tracker

![CI](https://github.com/HBasra1428/job-application-tracker/actions/workflows/ci.yml/badge.svg)

Tracks job applications from "saved" to "offer", keeps a full history of every status change, and turns confirmation, interview and rejection emails into updates, without changing anything silently when the parser isn't sure.

**Live demo:** https://job-application-tracker-c5fe.onrender.com · click **Try the demo** for a read-only account with sample data. It runs on a free plan, so the first visit after 15 idle minutes takes about a minute to wake up.

## Features

- Email + password accounts (argon2 hashes, JWT in an httpOnly cookie)
- Applications with company, role, posting URL, location, date applied and notes
- Status pipeline **Saved → Applied → OA/Assessment → Interview → Offer / Rejected / Ghosted**, with only forward moves allowed unless you explicitly override
- Append-only status history, shown as a timeline per application
- Dashboard: counts per status, response rate, applications with no reply in 21+ days, and deadlines/interviews coming up this week
- Search by company or role; filter by status and date applied
- Email ingestion: paste an email and it is classified, matched to an application, and applied only if the confidence is at least 0.85. Everything else waits in a **review queue** where one click confirms or corrects it

## Architecture

```mermaid
flowchart LR
  B[Browser<br/>React + TanStack Query] -->|/api, same origin, cookie| A[FastAPI]
  A --> P[(PostgreSQL)]
  A --> E[Email pipeline<br/>classify → match → score]
  E -->|confidence ≥ 0.85| P
  E -->|below threshold| Q[Review queue]
  Q -->|human confirms| P
```

| Layer | Choice |
| --- | --- |
| Frontend | React 19, Vite, TypeScript, TanStack Query, React Router |
| Backend | FastAPI, SQLAlchemy 2.0, Alembic, argon2-cffi, PyJWT, rapidfuzz |
| Database | PostgreSQL (SQLite works for local dev) |
| Tests | pytest + httpx (API, parser, rules), Playwright (end to end) |
| Lint/types | ruff, mypy `--strict`, oxlint, tsc |

### Data model

`users`, `applications`, `status_events` (append-only), `emails`, `events` (deadlines and interviews). See [backend/src/jobtracker/models.py](backend/src/jobtracker/models.py).

## Design decisions

- **Separate status history table.** Changing `current_status` and inserting the `status_events` row happen in one transaction, so they can't disagree. The history also makes stats honest: response rate counts an application that went Applied → Ghosted → Interview as a reply.
- **Rules, not ML, for classification.** Phrases ("thank you for applying", "unfortunately", "online assessment") weighted by type, plus known applicant-tracking-system sender domains (Greenhouse, Lever, Workday…). Easy to test and explain; an ML model would need labelled data this project doesn't have. All 26 fixture emails classify correctly and all 23 company names are extracted correctly. The fixtures are hand-written stand-ins; replace them with real (anonymised) emails.
- **Confidence = classifier score × match score.** Company matching uses rapidfuzz against the sender's display name, domain and the ATS mailbox (`pwc@myworkday.com`), plus whole-word mentions in the subject and body, so a short name like "Ion" doesn't match inside "application". If two applications tie (two roles at one company), confidence drops and a human decides.
- **Idempotent ingestion.** Each email is stored under a unique `(user_id, message_id)`. Pasted emails use a content hash as the id, so re-pasting (or, later, re-polling Gmail) never processes the same email twice.
- **Every query is scoped by `user_id`.** Another user's id returns 404, and a test proves user A can't read or change user B's applications, events or emails.
- **One origin.** In production FastAPI serves the built React app, so the auth cookie is `SameSite=Lax`, there is no CORS configuration to get wrong, and the app deploys as one service.
- **Enums as VARCHAR + CHECK.** Portable between Postgres and SQLite and easy to extend in a migration, while the database still rejects bad values.
- **A notebook, not a dashboard.** The home page opens with a short written brief built from your data ("Interview with RBC on Friday. Two emails to look at…"). It sits huge on a field of ballpoint blue, with pen marks drawn from the data: a yellow loop around what needs you, a red strike through closed applications. Status is a word with a four-tick checklist instead of rainbow colours. Light and dark themes, both WCAG AA. The design is written up in [frontend/DESIGN.md](frontend/DESIGN.md).

## Run it

**With Docker** (API, Postgres and the frontend):

```powershell
docker compose up --build
```

Then open http://localhost:8000.

**For development** you need [uv](https://docs.astral.sh/uv/) and Node 24:

```powershell
cd backend; uv sync; uv run alembic upgrade head; uv run python -m jobtracker.seed
```

```powershell
cd backend; uv run uvicorn jobtracker.main:app --reload
```

```powershell
cd frontend; npm install; npm run dev
```

Open http://localhost:5173 (Vite proxies `/api` to port 8000). Without `DATABASE_URL` the API uses `backend/jobtracker.db` (SQLite). API docs are at http://localhost:8000/docs.

## Tests

```powershell
cd backend; uv run pytest; uv run ruff check .; uv run mypy
```

```powershell
cd frontend; npm run lint; npm run build; npm run test:e2e
```

- **pytest (101 tests):** allowed and blocked transitions, the 21-day ghosting rule, the email fixtures, auth, per-user isolation, dashboard maths, and the full ingestion/review flow. CI runs them against Postgres; locally they use a temporary SQLite file. Set `TEST_DATABASE_URL` to test against Postgres. Tests never touch `DATABASE_URL`.
- **Playwright (6 flows):** sign up/log in, the status pipeline and override, editing and upcoming dates, search and filters, email ingestion with the review queue, and the read-only demo. They start their own API (fresh SQLite, migrated and seeded) and Vite on ports 8100/5180.

## Configuration

| Variable | Default | Notes |
| --- | --- | --- |
| `DATABASE_URL` | `sqlite:///./jobtracker.db` | `postgresql://…` URLs (Neon, Render) work as-is |
| `JWT_SECRET` | dev-only value | **Set this in production** (32+ random bytes) |
| `COOKIE_SECURE` | `false` | Set `true` behind HTTPS |
| `DEMO_EMAIL` | `demo@jobtracker.dev` | The read-only demo account; reset by `python -m jobtracker.seed` |

## Deploy

Free hosting: Render's free plan for the app, Neon's free plan for Postgres. The Dockerfile builds one image that migrates the database, reseeds the demo account and serves on `$PORT`. Secrets live only in Render's settings, never in the repo.

1. **Neon:** create a project in AWS US West 2 (Oregon), the same region as the Render service. Copy the **direct** connection string, not the pooled one, from Connect.
2. **Render:** New → Blueprint, pick this repo (give Render's GitHub app access to it first) and paste the Neon string when it asks for `DATABASE_URL`. [render.yaml](render.yaml) sets the rest: free plan, `/api/health` check, a generated `JWT_SECRET`, `COOKIE_SECURE=true`, and deploys only after CI passes on `main`.

The free plan sleeps after 15 minutes with no traffic, so the first visit after that takes about a minute.

## Not built yet

- **Gmail polling.** Reading Gmail is a restricted Google scope: without Google's verification the app stays in testing mode, limited to test users added by hand, and sign-ins expire after about a week. The pipeline is ready (`ingest()` takes sender, subject, body and a message id); what's missing is Google sign-in, a 15-minute poller and a Google Cloud OAuth client. Until then, paste emails into the Inbox.
- Stretch goals: CSV export, weekly digest of stale applications, bookmarklet.
