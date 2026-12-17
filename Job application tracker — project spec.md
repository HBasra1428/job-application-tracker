# Job application tracker — project spec

Dec 14, 2026 · @Himanshu

## Overview and goals

A web app that tracks job applications from "applied" to "offer", and logs new applications from confirmation emails without manual entry. It is a 5-week build, scoped to start after the Calgary Transit tracker ships.

**The problem:** During a co-op search you apply to dozens of postings, and the status of each lives in scattered emails. Spreadsheets go stale because updating them is manual.

**Goals**

- Every application, its status and its deadlines in one dashboard
- Confirmation and rejection emails picked up and matched to the right application automatically
- A full history of status changes for each application, not just the current status
- Deployed with a live demo link, a test suite and CI, linked from the portfolio site

**Out of scope:** auto-applying to jobs, scraping job boards, and AI-written cover letters. They add risk and scope without showing better engineering.

## Features: MVP vs stretch

The MVP works with no email integration at all, so you have a working, deployable app by week 3 even if the Gmail part slips.

**MVP (must ship)**

- [ ] Sign up and log in (email + password, hashed with bcrypt or argon2)
- [ ] Add, edit and delete applications: company, role, posting URL, date applied, location, notes
- [ ] Status pipeline: Saved → Applied → OA/Assessment → Interview → Offer / Rejected / Ghosted
- [ ] Status history: each change stored with a timestamp, shown as a timeline per application
- [ ] Dashboard: counts per status, response rate, and applications with no reply after 21 days flagged as likely ghosted
- [ ] Deadlines and interview dates with an "upcoming this week" list
- [ ] Filter and search by company, status and date

**Core differentiator (the nuance)**

- [ ] Email ingestion: confirmation, interview-invite and rejection emails create or update applications
- [ ] A review queue for emails the parser isn't confident about, so nothing is changed silently

**Stretch (only if time allows)**

- [ ] CSV export
- [ ] Weekly email digest of stale applications
- [ ] Browser bookmarklet that saves a posting from the job page in one click

## Tech stack

The frontend reuses the React + Vite setup from your portfolio site. The backend is Python, which also matches common bank co-op stacks and the transit tracker.

| Layer | Choice | Why |
| --- | --- | --- |
| Frontend | React + Vite + TypeScript, TanStack Query | Same tooling as your portfolio; TypeScript shows type discipline |
| Backend | FastAPI (Python) | Typed request models, auto-generated API docs at /docs |
| Database | PostgreSQL (Neon free tier) | Relational data with real constraints; free hosted Postgres |
| ORM and migrations | SQLAlchemy 2.0 + Alembic | Versioned schema changes, a common interview topic |
| Auth | JWT in httpOnly cookies, argon2 password hashing | Avoids storing tokens in localStorage |
| Background jobs | APScheduler, or a cron-triggered endpoint | Polls for new emails every 15 minutes |
| Email | Gmail API (read-only), with a forwarding fallback | See the email parsing section |
| Testing | pytest + httpx, Vitest for the frontend | Fast unit and API tests |
| Deploy | Render or Fly.io (API), Vercel or GitHub Pages (frontend) | Free tiers, deploy on push |

If you'd rather stay in one language, Node + Express + Prisma is an equally good backend; the rest of this spec still applies.

## Data model

Five tables. Status changes go in their own table, which gives you an audit trail and makes the dashboard stats simple queries.

| Table | Key columns | Notes |
| --- | --- | --- |
| users | id, email (unique), password\_hash, created\_at |  |
| applications | id, user\_id, company, role, posting\_url, location, applied\_on, current\_status, notes, updated\_at | Index on (user\_id, current\_status) |
| status\_events | id, application\_id, from\_status, to\_status, source (manual / email), email\_id, occurred\_at | Append-only: rows are never updated or deleted |
| emails | id, user\_id, gmail\_message\_id (unique), sender, subject, received\_at, parsed\_type, confidence, matched\_application\_id, review\_state | The unique message ID makes re-polling safe |
| events | id, application\_id, kind (deadline / interview), at, notes | Feeds the "upcoming this week" list |

**Rules the code must enforce**

- Status is an enum, and only allowed transitions are accepted (for example, Offer can't go back to Applied without an explicit override).
- `current_status` on applications and the new `status_events` row are written in one database transaction, so they can never disagree.
- Every query is scoped by `user_id`. Add a test that proves user A can't read user B's applications.

## Email parsing design

This is the part that makes the project interesting: messy real-world input, a confidence score, and a human in the loop when the parser isn't sure.

*Diagram: Only confident matches change your data automatically (email ingestion flow · 3 steps, 1 decision)*

Each new email goes through three steps. Anything below the confidence threshold waits in the review queue instead of changing your data.

1. **Fetch.** Poll the Gmail API with a search query (for example, emails from the last day mentioning "application" or "interview"). Store each message ID; the unique constraint means a re-run never processes the same email twice.
2. **Classify** into confirmation, assessment, interview invite, rejection, offer, or not job-related. Start with rules: sender domains of applicant tracking systems (Workday, Greenhouse, Lever and similar) plus subject and body phrases such as "thank you for applying" or "unfortunately". Rules are easy to test and explain.
3. **Match** to an existing application by comparing the company name with the sender's display name and domain, using fuzzy string matching (the `rapidfuzz` library). No match plus a confirmation email creates a new application.

**Confidence:** Combine the classifier and match scores into one number from 0 to 1. Auto-apply above a threshold you tune (start around 0.85); everything else goes to the review queue, where one click confirms or corrects it.

**Gmail access caveat:** Read access to Gmail is a restricted Google scope. Without Google's verification, the app stays in "testing" mode, limited to test users you add by hand, and sign-ins expire after about a week. That's fine for a portfolio project; say so in the README. Offer a fallback for demo visitors: forwarding emails to an inbound address (Postmark or Mailgun inbound parsing), or pasting an email's text.

**Test fixtures:** Save 20–30 real application emails (with personal details removed) as test files. Each one has an expected type and match, so every parser change runs against real examples.

## Testing, CI and deployment

Aim for tests on the risky logic rather than a coverage number: the parser, status transitions and per-user data access.

- **Unit tests:** email classification against the fixture set, company matching, allowed and blocked status transitions, ghosted-after-21-days logic.
- **API tests:** each endpoint with pytest + httpx against a throwaway Postgres (a Docker container in CI), including the "user A can't see user B's data" test.
- **Frontend:** a few Vitest component tests for the status pipeline and the review queue.
- **CI:** GitHub Actions on every push and pull request runs linting (ruff, eslint), type checks (mypy, tsc) and all tests. Put the passing badge in the README.
- **Docker:** a `docker-compose.yml` that starts the API, database and frontend with one command.
- **Deploy:** auto-deploy from the main branch; secrets (database URL, Google client secret, JWT key) only in the host's environment settings, never in the repo.
- **Demo account:** seed a read-only demo user with sample data, so recruiters can click around without connecting Gmail.

## Milestones

Five weeks at roughly 8–10 hours a week. Each week ends with something that runs and is deployed, so the project is still showable if a later week slips.

1. **Week 1: Skeleton.** Repo, Docker Compose, FastAPI + Postgres + Alembic, CI running on an empty test suite. Auth (sign up, log in, log out) deployed.
2. **Week 2: Core tracker.** Application CRUD, status transitions with `status_events`, the per-user access test. Basic React list and detail pages.
3. **Week 3: Dashboard.** Status counts, response rate, ghosted flags, upcoming deadlines, search and filters. Demo account seeded. *This is a complete, resume-ready MVP.*
4. **Week 4: Email ingestion.** Google sign-in, Gmail polling, rule-based classifier, fuzzy matching, fixture tests.
5. **Week 5: Review queue and polish.** Confidence scoring, review queue UI, README with architecture diagram and design decisions, link on your portfolio site.

## Resume bullets and interview talking points

Draft bullets to fill in with your real numbers once it's built. Don't use a figure you haven't measured.

- Built a full-stack job application tracker (React, TypeScript, FastAPI, PostgreSQL) with an append-only status history and a dashboard of response rates and stale applications
- Automated application logging by parsing Gmail notifications with a rule-based classifier and fuzzy company matching; \[X\]% of \[N\] test emails classified correctly, with low-confidence matches routed to a review queue
- Shipped with Docker, GitHub Actions CI (lint, type checks, \[N\] tests) and auto-deploys; seeded a demo account for reviewers

**Questions to be ready for**

- Why rules instead of a machine learning model for classification? (Explainable, testable, enough data for rules; an ML model would need labelled data you don't have.)
- How do you avoid processing the same email twice? (Unique message ID, idempotent processing.)
- Why a separate status history table? (Audit trail, simpler stats, never lose what happened.)
- How would this scale to 10,000 users? (Gmail push notifications instead of polling, a job queue, rate-limit handling.)
