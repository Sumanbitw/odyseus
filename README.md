# Odyssey

An applicant tracking system for the whole talent journey, built from the *Odyssey Pitch Deck*:
**request → approve → publish → source & screen → interview → select & offer → join**, plus an
employee referral programme with points, levels and a reward lifecycle.

| Layer    | Stack                                              |
| -------- | -------------------------------------------------- |
| Database | Supabase (PostgreSQL)                              |
| API      | Node.js 20+, Express 5, `pg`, Zod, JWT             |
| Frontend | React 18, TypeScript, Vite, React Router, TanStack Query |

```
odyseus/
├── docker-compose.yml     optional local PostgreSQL
├── backend/               Express API (src/routes, src/lib, src/db/migrations)
└── frontend/              React + TypeScript app (src/pages, src/components)
```

## Run it

```bash
# 1. API  → http://localhost:4000
#    Settings live in backend/.env (Supabase URL, JWT secret, CORS).
cd backend
npm install
npm run db:reset        # applies migrations and loads demo data
npm run dev

# 3. web  → http://localhost:5173   (proxies /api to the API)
cd ../frontend
npm install
npm run dev
```

Demo accounts (password `Odyssey123!`), also available as one-click chips on the sign-in page in dev:

| Role      | Email                    |
| --------- | ------------------------ |
| HR Admin  | `hr@odyssey.test`        |
| Manager   | `manager@odyssey.test` (also `manager2@…`) |
| Employee  | `employee@odyssey.test` (also `employee2@…`) |
| Candidate | `candidate@odyssey.test` |

## How the deck maps to the product

| Deck                                   | Where it lives                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------ |
| Four roles, each seeing only what they need | Role-based routes and navigation; API guards on every endpoint            |
| Approved before it's posted            | Hiring request (headcount, salary range, budget) → HR decision with reason → job |
| Send back or reject, always with a reason | `POST /requests/:id/decision` requires a reason; history comes from the audit log |
| One pipeline, every source             | Careers site, referrals and sourced résumés all create `applications`         |
| Duplicate profiles flagged             | Candidates are unique by email; sourcing an existing person reuses the profile |
| Interview invite previewed before sending | `POST /interviews/preview`, then `POST /interviews`                         |
| Fair, independent feedback             | Scorecards are immutable and hidden until you submit your own (see below)      |
| Select once all feedback is in         | `POST /applications/:id/select` refuses unless every scorecard is in, or an exception reason is recorded |
| Offers with two keys                   | Manager approves, then a *different* HR Admin signs off; offer expires after 7 days (setting) |
| Joining, vacancy fills itself          | Pre-boarding checklist; confirming joining increments `filled` and closes the job at full |
| Referral points, levels, badges, Hall of Fame | `point_events` (each milestone awarded once), levels Spotter → Ambassador |
| Duplicates caught, first referrer credited | Unique index on active referrals per job + candidate                      |
| Retention countdown, paid exactly once | Joining starts `retention_ends_at` (90 days, configurable); every reward transition is a guarded `UPDATE` |
| Employees never see salaries or scorecards | Referral endpoints return progress only; application detail is 403 for non-panelists |
| Live reports and a full audit trail    | `GET /reports/overview`, `GET /audit`                                          |

### Scorecard visibility

* A panelist sees **nothing** from the others until they have submitted their own.
* HR Admin and the hiring manager (if not on the panel) see scorecards once the **whole panel** has submitted.
* Interviewers never see offers, salaries or internal notes.

## API overview

All routes are under `/api`; send `Authorization: Bearer <token>`. Responses are camelCase JSON.

| Area          | Endpoints |
| ------------- | --------- |
| Auth          | `POST /auth/register` (candidates), `POST /auth/login`, `GET /auth/me` |
| Users         | `GET /users`, `POST /users`, `PATCH /users/:id`, `GET /users/directory` (HR) |
| Requests      | `GET/POST /requests`, `GET/PATCH/DELETE /requests/:id`, `POST /requests/:id/submit`, `POST /requests/:id/decision` |
| Jobs          | `GET /jobs` (`?scope=manage`), `GET /jobs/:id`, `POST /jobs`, `PATCH /jobs/:id`, `POST /jobs/:id/status`, `POST /jobs/:id/apply` |
| Applications  | `GET /applications`, `GET /applications/mine`, `GET /applications/:id`, `POST /applications` (sourced), `POST /applications/:id/stage`, `/select`, `/withdraw`, `/join` |
| Interviews    | `GET /interviews`, `GET /interviews/mine`, `GET /interviews/:id`, `POST /interviews/preview`, `POST /interviews`, `PATCH /interviews/:id`, `POST /interviews/:id/scorecard` |
| Offers        | `GET /offers`, `POST /offers`, `POST /offers/:id/manager-approval`, `/hr-approval`, `/withdraw`, `/respond` |
| Pre-boarding  | `PATCH /onboarding/:id`, `POST /onboarding/application/:applicationId` |
| Referrals     | `POST /referrals`, `GET /referrals/mine`, `/summary`, `/leaderboard`; HR: `GET /referrals`, `POST /referrals/:id/reward` |
| Reports etc.  | `GET /reports/overview`, `GET /audit`, `GET/PATCH /settings`, `GET /notifications`, `GET /health` |

Application stages: `applied → screening → shortlisted → interview → selected → offered → accepted → pre_boarding → joined`
(plus `rejected` and `withdrawn`). Reward states: `retention_pending → eligible → approved → sent_to_payroll → paid`.

## Tests

`backend/test/journey.test.js` walks the whole journey against a real Postgres, including the
rules above (hidden scorecards, two-key offers, duplicate referrals, paying a reward once).
**It wipes the schema**, so give it a throwaway database (local Postgres from `docker compose`,
not the Supabase project the app uses):

```bash
cd backend
TEST_DATABASE_URL=postgres://odyssey:odyssey@localhost:5432/odyssey_test npm test
```

## Background work

A small in-process scheduler (every 5 minutes) sends interview reminders 24h ahead, expires unanswered
offers, and promotes referral rewards to *eligible* when retention ends. Each task is idempotent, so it
is safe on multiple instances. Move it to a proper job runner when you scale out.

## Not built yet

These are in the deck's story but need decisions or third-party accounts first:

* **Document storage.** Candidates pick a file and its name is recorded, but the bytes are not stored yet. Choose an object store (S3, GCS, …) and add a signed-upload endpoint.
* **Real email.** `notify()` writes in-app notifications and logs the email to the console. Plug a provider into `backend/src/lib/notify.js`.
* **Google Meet / Zoom link creation, job-board integrations, optional assessments, Ask Compass AI, referral challenges.**
* **Password reset / SSO.** Staff are created by HR Admin with a temporary password.
