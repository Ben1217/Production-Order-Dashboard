# Production Order Dashboard

A shop-floor dashboard for scheduling and tracking production orders. Planners sign in, create orders, see them ranked by a rule-based priority score, filter, search and page through thousands of orders, and move each order through an enforced status lifecycle.

- **Backend:** Node.js, Express 4, SQLite through the built-in `node:sqlite` module, Zod validation, JWT sign-in (`jose`, `bcryptjs`, `express-rate-limit`)
- **Frontend:** Vue 3 (Composition API), Pinia, Vite
- **Tests:** Vitest on both sides (Supertest for HTTP, `@vue/test-utils` for components)

## Live deployment

| | URL | Status |
| --- | --- | --- |
| Frontend (Vercel) | https://production-order-dashboard-bay.vercel.app/ | Production deployment, calling the Render API below. Tested end to end on 2026-12-04 (see below). Deploy steps: [Deployment](#deployment). |
| Backend API (Render) | https://production-order-api-mnxz.onrender.com | A Render web service (`production-order-api`, free plan, branch `main`) exists. Checked 2026-12-04: `GET /api/health` returned `200`, `GET /api/orders` without a token returned `401 AUTH_REQUIRED`, and a preflight from a foreign origin received no CORS approval. |

**End-to-end test of the deployed app (2026-12-04, real browser, Chromium).** On the Vercel URL:

- a wrong password was rejected ("Incorrect username or password.") and the production account signed in;
- 9 orders loaded, and every API request went to the Render host (cross-origin, so the Render `CORS_ORIGIN` setting accepts the Vercel origin);
- an order created from the brief's three fields (product, quantity, due date) got the next order number, `PO-2026-1010`;
- **Start** moved it to In Progress with a score of 43, which matches the formula (Normal 25 + due in 5 days 8 + 120 units 5 + in progress 5);
- a page reload kept the session;
- the test order was then deleted (the board returned to its 9 orders) and sign-out returned to the sign-in page.

Not covered by this test: the production credentials (held by the author, not in this repository), Safari or Firefox, and phone-sized screens on the live site (those were checked locally). The free Render plan sleeps when idle, so the first request after a pause can be slow (the health check above took 27 s).

---

## For non-technical readers

SuDu AI's goal is to automate around 80% of routine operations so people can spend their time on the exceptions. This dashboard takes over one routine job today: deciding what to work on next. Instead of a planner re-sorting a spreadsheet every morning, each open order gets a priority score worked out from how urgent it was marked, how close (or past) its due date is, how large it is and whether work has already started. The list re-ranks itself every time it loads, so the most pressing job is always at the top. Status changes follow fixed rules, so a finished order can never reappear as waiting, and every entry is checked before it is saved. The score is a transparent set of rules, not a trained AI model: anyone can open "How is the priority score calculated?" and see exactly why an order ranks where it does, and planners keep the final say. The same data and rules are the groundwork for the next steps: flagging orders likely to miss their date, proposing a schedule for each workstation, and later tuning the score with the plant's own history.

---

## Quick start

### Prerequisites

- **Node.js 22.13 or newer.** The backend uses the built-in `node:sqlite` module, which runs without a flag from 22.13. Tested on Node 24.14.0.
- **npm 10 or newer.**

No database server is needed. The SQLite file is created at `backend/data/production-orders.db` on first start, and `backend/src/db/schema.sql` is applied automatically.

### 1. Start the API

```bash
cd backend
cp .env.example .env        # PowerShell: Copy-Item .env.example .env
npm install
npm run dev
```

The API listens on `http://localhost:3001`. On startup it:

- adds 9 sample orders when the database is empty (`SEED_ON_EMPTY=false` turns this off), and
- creates the sign-in account named by `AUTH_USERNAME` / `AUTH_PASSWORD`, or updates its password if it changed.

It refuses to start, listing every problem, when the configuration is invalid (for example a missing or short `JWT_SECRET`). The values in `.env.example` work for local use; for anything shared, replace `JWT_SECRET` and `AUTH_PASSWORD` (see [Configuration](#configuration)).

### 2. Start the dashboard

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. The Vite dev server forwards `/api/*` to port 3001, so no frontend configuration is needed locally.

### 3. Sign in (local demo account)

| Username | Password |
| --- | --- |
| `planner` | the `AUTH_PASSWORD` in `backend/.env` (`change-me-local-demo` if you copied `.env.example` unchanged) |

This is a local example only. The API refuses any `JWT_SECRET` or `AUTH_PASSWORD` containing `change-me` when `NODE_ENV=production`, so the example values can't end up in a deployment. Credentials for a deployed copy are chosen in Render's dashboard when deploying and are never stored in this repository.

### Try it with thousands of orders

Stop the API, then replace every order with 5,000 generated ones and start it again:

```bash
cd backend
npm run seed:bulk
npm run dev
```

For a different count (1 to 100,000): `npm run seed -- --reset --bulk=20000`. Seeding never touches the sign-in account.

---

## Configuration

### Backend (`backend/.env`, or the host's environment)

All settings are read and checked in one place, `backend/src/config/env.js`. Variables already set in the environment take precedence over `.env`.

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `JWT_SECRET` | **yes** | — | Secret that signs login tokens (HS256). At least 32 characters. Generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`. |
| `AUTH_USERNAME` | with `AUTH_PASSWORD` | — | Sign-in account created at startup. 3–64 letters, digits, `.`, `_`, `-` or `@`. |
| `AUTH_PASSWORD` | with `AUTH_USERNAME` | — | Its password: 8+ characters, at most 72 bytes (bcrypt's limit). Stored only as a bcrypt hash; changing it and restarting updates the hash. |
| `JWT_TTL_MINUTES` | no | `480` (8 h) | How long a sign-in lasts, 5–1440 minutes. |
| `CORS_ORIGIN` | no | `http://localhost:5173` | Browser origins allowed to call the API, comma-separated (e.g. `https://your-app.vercel.app`). |
| `TRUST_PROXY` | no | `false` | Number of reverse proxies in front of the API (e.g. `1` on Render). Used to find each client's IP for the sign-in rate limit. |
| `PORT` | no | `3001` | API port. If you change it, also change the proxy target in `frontend/vite.config.js`. |
| `NODE_ENV` | no | `development` | `production` refuses example (`change-me`) values; `test` silences the server error log. |
| `DB_PATH` | no | `./data/production-orders.db` | SQLite file, relative to `backend/`. `:memory:` gives a throwaway database. |
| `SEED_ON_EMPTY` | no | `true` | Add sample orders on startup when there are none. |

If neither `AUTH_USERNAME` nor `AUTH_PASSWORD` is set and no account exists yet, the API starts but warns that nobody can sign in.

### Frontend (`frontend/.env.local`, or Vercel's environment settings)

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `/api` | The API's URL **including** `/api`, e.g. `https://production-order-api.onrender.com/api`. Leave unset locally (the dev proxy handles it). It is built into the public JavaScript, so it must never hold a secret. |

## Scripts

| Backend (`cd backend`) | What it does |
| --- | --- |
| `npm run dev` | Start the API and restart it when files change |
| `npm start` | Start the API |
| `npm run seed` | Add the sample orders, only if there are none |
| `npm run seed:reset` | Replace all orders with the sample orders |
| `npm run seed:bulk` | Replace all orders with 5,000 generated orders |
| `npm test` | Run all backend tests |
| `npm run test:coverage` | Run the tests with a coverage report |

| Frontend (`cd frontend`) | What it does |
| --- | --- |
| `npm run dev` | Start the dev server on port 5173 |
| `npm run build` | Build the production bundle into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Run all frontend tests |
| `npm run test:coverage` | Run the tests with a coverage report |

---

## Technical choices

| Choice | Why |
| --- | --- |
| **SQLite via `node:sqlite`** | A real SQL database with transactions, constraints and indexes, but no server to install: reviewers run two `npm install`s and nothing else. Built into Node 22.13+, so there is no native module to compile. Trade-offs: one writer at a time and a local file, which is why [Scalability](#scalability-considerations) plans a move to PostgreSQL for multi-instance use. |
| **Express 4** | Small, well understood, and enough for a JSON API: routing, middleware and one error handler. |
| **Zod** | One schema per request shape gives both validation and clear, field-level messages (`details[].path`) that the form shows beside each field. Schemas are strict, so unknown fields are rejected instead of silently ignored. |
| **`jose`** | Standards-based JWT signing and verification with no dependencies. Verification pins the algorithm (HS256) and checks issuer, audience, expiry and required claims. |
| **`bcryptjs`** | bcrypt password hashing (cost 12) in plain JavaScript, so it installs on any host without build tools. |
| **`express-rate-limit`** | Limits failed sign-in attempts per client IP to slow password guessing. |
| **Vue 3 + Pinia** | As requested. One Pinia store owns order state and another owns the session; components stay presentational and easy to test. |
| **Vite + Vitest** | Fast dev server with an API proxy, and a test runner that shares the same config. |
| **`cors`, `dotenv`** | `cors` applies the `CORS_ORIGIN` allow-list; `dotenv` loads `backend/.env` for local runs (values already in the environment win). |
| **No UI library** | Small hand-written components on a shared set of design tokens (`frontend/src/styles/`) keep the production build at about 49 KB of gzipped JavaScript and 6 KB of CSS (`vite build`, 2026-12-04), and avoid fighting a library's markup for ARIA. |

---

## Architecture overview

### System overview

```text
  Browser: Vue 3 single-page app (Pinia stores)
      │  fetch('/api/...'), Authorization: Bearer <JWT>
      │  locally: the Vite dev server (port 5173) proxies /api to port 3001
      │  deployed: straight to VITE_API_BASE_URL, cross-origin (CORS allow-list)
      ▼
  Express API (Node.js, port 3001)      routes → controllers → services → repositories
      │  parameterised SQL through node:sqlite
      ▼
  SQLite file (backend/data/production-orders.db)
      tables: production_orders, users      schema: backend/src/db/schema.sql
```

- **The frontend** only talks to the API, through `api/httpClient.js`. It never touches the database, and it keeps no copy of the business rules: the API sends each order's score, level, overdue flag and allowed status changes.
- **The API** validates every request, enforces the status lifecycle, computes the priority score on every read and returns one JSON error shape. Everything except `/api/health` and `/api/auth/login` needs a token.
- **The database** is one SQLite file, created on start by running `schema.sql` (`CREATE TABLE IF NOT EXISTS`, so it is safe to repeat; there is no migration tool, so a future schema change needs a migration step), with 9 sample orders added when it is empty. The deployed variant of this picture is under [Deployment](#deployment).

### Backend: a layered request flow

```text
HTTP request
  → app.js                               CORS, JSON body limit, routes
  → middleware/requireAuth.js            every /api/orders route: verify the Bearer token, else 401
  → routes/*.routes.js                   map URLs to controller methods (login is rate-limited)
  → controllers/*.controller.js          validate params, query and body with Zod; shape the response
  → services/*.service.js                business rules: transitions, scoring, sorting, paging, KPIs, sign-in
  → repositories/*.repository.js         parameterised SQL, nothing else
  → SQLite (node:sqlite)

Any thrown error → middleware/errorHandler.js → { "error": { "code", "message", "details" } }
```

- **Configuration is read once** (`config/env.js`) and passed in. `createApp({ db, authService, nowFn, corsOrigins, trustProxy })` never reads environment variables, so tests build the app around an in-memory database, a fixed clock and a test signing key.
- **Domain modules** (`domain/statusTransitions.js`, `domain/priorityScore.js`, `domain/pagination.js`) are pure functions with no HTTP or database imports.
- **Only repositories touch SQL.** Switching databases means replacing those modules.

### Frontend

- **`api/httpClient.js`** is the only code that calls `fetch`. It adds `Authorization: Bearer <token>`, turns every failure into an `ApiError` with a message the UI can show, and reports any 401 so the session can end.
- **`stores/auth.js`** holds the session (token, username, expiry), signs in and out, signs the user out by itself when the token expires, and restores the session after a page reload.
- **`stores/orders.js`** owns filters, the current page, loading and error state, and every order action. It debounces search by 300 ms, ignores responses to superseded requests, and is reset whenever the session changes, so nothing from one session shows in the next.
- **Components:** `App.vue` (shows the sign-in form or the dashboard, and the message toasts), `LoginForm`, `KpiSummary` (board-wide summary cards that double as status filters), `OrderToolbar` (search, status and planner-priority filters), `OrderForm`, `OrderTable`, `StatusToggleButton` (row actions), `StatusBadge`, `StatusFilter`, `PriorityScoreHelp`, `PaginationControls` and `ConfirmDialog` (the in-app confirmation for cancelling or deleting).
- **Styling:** no UI library. Colours, type sizes, spacing and control sizes are CSS custom properties in `src/styles/tokens.css`; shared buttons, inputs and focus styles are in `src/styles/base.css`; each component adds only its own scoped CSS.
- **Dates and times** are formatted by `utils/formatDate.js` with fixed month names, parsing `YYYY-MM-DD` by text rather than `Date`, so a due date can never shift by a day with the viewer's time zone.

**Layouts.** From 1280 px the order list is a full table with a sticky header. From 1024 to 1279 px the Workstation column moves into the product cell so every column still fits. Below 1024 px each order becomes a card (the table keeps its ARIA table roles and a hidden header row for screen readers) with a "Sort by" control in place of the column headers. The summary cards go from five in a row to three and two, then two per row on phones.

**Accessibility, as built and as checked.** Labelled fields with errors beside them and focus moved to the first problem; alerts and status messages in live regions; `aria-sort` on sortable columns; priority levels written out as words, not colour alone; a modal confirmation dialog (focus starts on the safe "Keep order" button, Esc cancels, focus returns to the button that opened it); visible keyboard focus. On 2026-12-04, at 320 to 1440 px, a script measured text contrast on the sign-in page, the dashboard, the new-order form with errors, the open status filter, a selected summary card, the dialog and both message types (about 1,650 element checks across 10 page states, none under the WCAG AA minimum of 4.5:1), and the layouts were checked for sideways overflow, including with every field at its maximum length. **Not done:** a screen-reader test (NVDA, VoiceOver) and an automated axe or Lighthouse audit.

### Project layout

```text
├── README.md
├── render.yaml                          # Render Blueprint for the API
├── .github/workflows/ci.yml             # CI: both test suites and the frontend build, on every push and PR
├── docs/ai-usage-log.md                 # How AI assistance was used, with the prompts
├── backend/
│   ├── .env.example
│   ├── src/
│   │   ├── app.js                       # Express app factory (testable without a port)
│   │   ├── server.js                    # Entry point: config, seed, sign-in account, shutdown
│   │   ├── config/env.js                # Reads and validates every environment variable
│   │   ├── config/database.js           # node:sqlite connection, pragmas, schema
│   │   ├── db/schema.sql                # Tables, CHECK constraints, indexes
│   │   ├── db/seed.js                   # Sample and bulk seed data, CLI flags
│   │   ├── domain/                      # statusTransitions, priorityScore, pagination
│   │   ├── validation/                  # Zod schemas: order.schemas, auth.schemas
│   │   ├── repositories/                # orders, users
│   │   ├── services/                    # orders (rules), auth (bcrypt + JWT)
│   │   ├── controllers/                 # orders, auth
│   │   ├── routes/                      # orders, auth (rate-limited login)
│   │   └── middleware/                  # requireAuth, errorHandler, asyncHandler
│   └── tests/                           # unit, service and HTTP tests; helpers/testApp.js
└── frontend/
    ├── .env.example
    ├── vite.config.js                   # Dev proxy and test/coverage settings
    ├── src/
    │   ├── App.vue, main.js
    │   ├── api/                         # httpClient, ordersApi, authApi
    │   ├── stores/                      # orders, auth
    │   ├── components/                  # LoginForm, KpiSummary, OrderToolbar, OrderForm, OrderTable,
    │   │                                # StatusToggleButton, StatusBadge, StatusFilter, PriorityScoreHelp,
    │   │                                # PaginationControls, ConfirmDialog
    │   ├── constants/                   # orderStatuses, priorityTiers, priorityBands, orderFieldRules, pagination
    │   ├── styles/                      # tokens.css (design tokens), base.css (buttons, inputs, focus)
    │   └── utils/                       # orderForm.js (validation, payloads, server-error mapping), formatDate.js
    └── tests/                           # components, stores, API client, sign-in flow, form and date helpers
```

---

## Authentication

- **Sign-in:** `POST /api/auth/login` with `{ "username", "password" }` returns a signed token:

  ```json
  {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "token_type": "Bearer",
    "expires_at": "2026-12-03T21:16:34.000Z",
    "user": { "username": "planner" }
  }
  ```

- **Every order endpoint requires the token** as `Authorization: Bearer <token>`. `GET /api/health` stays public for uptime checks.
- **Passwords** are stored only as bcrypt hashes (cost 12). An unknown username takes as long to reject as a wrong password, and both get the same message, so responses don't reveal which accounts exist. Usernames are matched without regard to case.
- **Tokens** are HS256 JWTs signed with `JWT_SECRET`, carrying the user id (`sub`), issuer, audience, issue time and expiry. Verification accepts only HS256 and checks all of these. The user must also still exist, so deleting an account ends its sessions.
- **Errors** say what to do next, with standard `WWW-Authenticate` headers: `AUTH_REQUIRED` (no token), `TOKEN_EXPIRED`, `INVALID_TOKEN` (tampered, wrong key, wrong audience, deleted user), `INVALID_CREDENTIALS`.
- **Brute-force protection:** after 10 failed sign-ins from one IP within 15 minutes, further attempts get `429 TOO_MANY_LOGIN_ATTEMPTS` with a `Retry-After` header. Successful sign-ins don't count.
- **In the browser:** the token is kept in `sessionStorage`, so a reload keeps you signed in and closing the tab signs you out. The password is never stored. The app signs you out when the token expires or the API rejects it, and tells you why on the sign-in form.
- **Accounts:** one account is created from `AUTH_USERNAME` / `AUTH_PASSWORD` at startup. There is no self-registration and every signed-in user has the same permissions (see [Assumptions](#assumptions)).

---

## Priority score

A **transparent, rule-based score**, not a trained machine-learning model. It lives in `backend/src/domain/priorityScore.js` as small tables of points that can be tuned, or extended with a new factor, without touching the calculation. The same rules are shown in the dashboard under "How is the priority score calculated?".

**Score = tier + due date + quantity + status**, rounded and kept within 1–100 for open orders.

| Factor | Points |
| --- | --- |
| **Tier** (chosen by the planner) | Low 10, Normal 25, High 45, Urgent 65 |
| **Due date** | Overdue: 35 + 2 per day late, up to 45. Not yet due: today 30, tomorrow 24, within 3 days 16, within 7 days 8, within 14 days 4, within 30 days 2, later 0 |
| **Quantity** | 0–15 on a log scale: `round(log10(quantity) / 6 × 15)`. Each tenfold increase adds the same 2.5 points (10 units 3, 100 units 5, 1,000 units 8, 50,000 units 12, 1,000,000 units 15) |
| **Status** | In progress +5 (keep started work moving), On hold −10, otherwise 0 |

**Levels** (`priority_band`): Critical 80–100, High 60–79, Medium 35–59, Low 1–34. Completed and cancelled orders score 0 with level None, so finished work never outranks open work.

**Worked examples** (as of 2026-12-03):

| Order | Calculation | Score |
| --- | --- | --- |
| Urgent, 1 day overdue, 120 units, in progress | 65 + 37 + 5 + 5 = 112, capped | **100 Critical** |
| High, due today, 250 units, pending | 45 + 30 + 6 + 0 | **81 Critical** |
| Normal, due in 7 days, 12 units, pending | 25 + 8 + 3 + 0 | **36 Medium** |
| The same order once started | 25 + 8 + 3 + 5 | **41 Medium** |
| Low, due in 60 days, 1 unit, on hold | 10 + 0 + 0 − 10 = 0, raised to the minimum | **1 Low** |

**When it updates:** the score is never stored; it is computed on every read from the order's current data and today's date. It therefore changes immediately when quantity, due date, tier or status is edited, and an order climbs on its own as its due date approaches. Higher quantities and closer or overdue deadlines always give an equal or higher score (tested in `backend/tests/domain.test.js`).

**Assumptions behind the weights:** the planner's tier is the strongest signal; lateness matters more than size; size grows the score slowly, because a large batch is not ten times more urgent than a small one; and started work gets a small boost so half-finished orders don't stall. The weights are a reasoned default to tune with the planners who use the board.

---

## REST API

Base URL: `/api`. All bodies are JSON. Every `/api/orders` endpoint requires `Authorization: Bearer <token>`.

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Health check (public) |
| `POST` | `/api/auth/login` | Sign in; returns a token (public, rate-limited) |
| `GET` | `/api/orders` | One page of orders, with pagination info and board KPIs |
| `GET` | `/api/orders/:id` | A single order |
| `POST` | `/api/orders` | Create an order (always starts as `pending`) |
| `PATCH` | `/api/orders/:id` | **Update the status** (`{ "status": "in_progress" }`) and/or edit an open order's details |
| `PATCH` | `/api/orders/:id/status` | Same status change, kept as an alias |
| `DELETE` | `/api/orders/:id` | Delete an order (`204 No Content`) |

### Listing orders: `GET /api/orders`

| Parameter | Values | Default |
| --- | --- | --- |
| `status` | `all`, one status, a comma-separated list, or a repeated parameter. Duplicates are ignored; `all` anywhere means every status. | `all` |
| `priority_tier` | `all`, `low`, `normal`, `high`, `urgent` | `all` |
| `workstation` | Exact name, case-insensitive | — |
| `search` | Text found in the order number, product, SKU or workstation; case-insensitive. `%` and `_` match literally. Up to 100 characters. | — |
| `sortBy` | `priority_score`, `due_date`, `created_at`, `quantity`, `order_number` | `priority_score` |
| `sortDir` | `asc`, `desc` | `asc` for `due_date` and `order_number`, otherwise `desc` |
| `page` | Whole number ≥ 1. A page past the end returns the last page. | `1` |
| `pageSize` | 1 to 100 | `25` |

Order numbers sort naturally (`PO-2026-999` comes before `PO-2026-1000`). Ties are broken by due date, then by id, so paging is stable.

```json
{
  "orders": [
    {
      "id": 1,
      "order_number": "PO-2026-1001",
      "product_name": "CNC Aluminum Motor Housing",
      "sku": "SKU-CNC-401",
      "quantity": 120,
      "workstation": "Line A - 5-Axis CNC",
      "priority_tier": "urgent",
      "status": "in_progress",
      "due_date": "2026-12-02",
      "notes": "Expedite anodized batch; QA sample pulled every 25 units.",
      "started_at": "2026-12-02T13:48:59.308Z",
      "completed_at": null,
      "created_at": "2026-12-03T07:48:59.309Z",
      "updated_at": "2026-12-03T07:48:59.309Z",
      "priority_score": 100,
      "priority_band": "critical",
      "days_until_due": -1,
      "is_overdue": true,
      "allowed_transitions": ["on_hold", "completed", "cancelled"],
      "primary_next_status": "completed"
    }
  ],
  "pagination": { "page": 1, "pageSize": 25, "totalItems": 5000, "totalPages": 200 },
  "summary": {
    "total": 5000,
    "filteredTotal": 5000,
    "activeCount": 3334,
    "overdueCount": 778,
    "averagePriorityScore": 55,
    "byStatus": { "pending": 1667, "in_progress": 1111, "on_hold": 556, "completed": 1111, "cancelled": 555 }
  }
}
```

`summary` describes the whole board whatever the filters are, except `filteredTotal`, which counts the orders that match them. The table's **Order ID** column shows `order_number`; the numeric `id` is what the URLs use.

### Creating an order: `POST /api/orders`

The brief's three fields are enough:

```json
{ "product_name": "CNC Aluminum Housing", "quantity": 120, "due_date": "2026-12-05" }
```

| Field | Rule |
| --- | --- |
| `product_name` | Required, 2–120 characters |
| `quantity` | Required, whole number from 1 to 1,000,000. A JSON number or a string of digits; `true`, arrays and `"1e2"` are rejected. |
| `due_date` | Required, a real calendar date as `YYYY-MM-DD`. Past dates are accepted. |
| `priority_tier` | `low`, `normal` (default), `high`, `urgent` |
| `sku` | Optional. Blank, or 2–40 characters, stored uppercase |
| `workstation` | Optional. Blank, or 2–80 characters |
| `order_number` | Optional. 3–32 letters, digits or hyphens, stored uppercase. Generated as `PO-<year>-<n>` when left out. Must be unique, ignoring case. |
| `notes` | Optional, up to 500 characters |

Unknown fields are rejected rather than silently ignored. For example, sending `status` returns `Field "status" is not allowed.`: new orders always start as `pending`.

### Updating an order: `PATCH /api/orders/:id`

Send a new `status`, any of the editable fields above (except `order_number`), or both:

```json
{ "status": "in_progress" }
```

- The status change must be allowed by the [lifecycle](#status-lifecycle); otherwise `409 INVALID_STATUS_TRANSITION`, with `details.allowedTransitions`.
- Starting an order records `started_at` and completing it records `completed_at`.
- A combined update is applied in one statement: if any part is rejected, nothing changes.
- Completed and cancelled orders can't be edited (`409 ORDER_TERMINAL`).
- An empty body returns `400`: `Provide a status or at least one editable field.`
- The response is the updated order with its new priority score.

### Status lifecycle

| Current status | Allowed next statuses | Main button |
| --- | --- | --- |
| `pending` | `in_progress`, `on_hold`, `cancelled` | **Start** |
| `in_progress` | `on_hold`, `completed`, `cancelled` | **Complete** |
| `on_hold` | `in_progress`, `cancelled` | **Resume** |
| `completed` | none (final) | — |
| `cancelled` | none (final) | — |

Each order in an API response carries its `allowed_transitions` and `primary_next_status`, so the UI never keeps its own copy of these rules.

### Errors

Every error has the same shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Product name must be at least 2 characters.",
    "details": [{ "path": "product_name", "message": "Product name must be at least 2 characters." }]
  }
}
```

| Status | Code | When |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | A param, query or body field is invalid. `details` lists one entry per problem. |
| 400 | `INVALID_JSON` | The body isn't valid JSON |
| 4xx | `BAD_REQUEST` | Any other unreadable request, such as an unsupported `Content-Encoding` (415) |
| 401 | `AUTH_REQUIRED` | No `Bearer` token was sent |
| 401 | `TOKEN_EXPIRED` | The token has expired: sign in again |
| 401 | `INVALID_TOKEN` | The token is tampered, signed with another key, for another audience, or its user no longer exists |
| 401 | `INVALID_CREDENTIALS` | Wrong username or password (same message for both) |
| 404 | `NOT_FOUND` | No order has that id |
| 404 | `ROUTE_NOT_FOUND` | Unknown URL |
| 409 | `DUPLICATE_ORDER_NUMBER` | The order number is already used (ignoring case) |
| 409 | `INVALID_STATUS_TRANSITION` | The status change isn't allowed. `details.allowedTransitions` lists the valid ones. |
| 409 | `ORDER_TERMINAL` | Editing a completed or cancelled order |
| 413 | `PAYLOAD_TOO_LARGE` | The body is over the 1 MB limit |
| 429 | `TOO_MANY_LOGIN_ATTEMPTS` | Too many failed sign-ins from this IP; see `Retry-After` |
| 500 | `INTERNAL_ERROR` | Unexpected failure. Details are logged on the server, never sent to the client. |

---

## Deployment

### Architecture

```text
Browser ──HTTPS──▶ Vercel (static Vue build, served from its CDN)
   │
   └──HTTPS, Authorization: Bearer <token>, CORS──▶ Render web service (Node + Express)
                                                        └─▶ SQLite file on the instance's disk
```

The frontend is static files; it talks to the API directly, cross-origin. The API allows only the origins in `CORS_ORIGIN`. Tokens travel in the `Authorization` header (no cookies), so there is no cross-site cookie or CSRF setup to get wrong.

### Steps

Prerequisite: the repository is pushed to GitHub (or GitLab/Bitbucket).

1. **API on Render.** In the Render dashboard choose **New > Blueprint** and select the repository. Render reads `render.yaml` and asks for three values:
   - `AUTH_USERNAME` and `AUTH_PASSWORD`: the account reviewers will sign in with. Use a strong password; values containing `change-me` are refused.
   - `CORS_ORIGIN`: enter `http://localhost:5173` for now; the Vercel URL replaces it in step 3.

   `JWT_SECRET` is generated by Render, `NODE_ENV=production`, `TRUST_PROXY=1` and Node 24.14.0 are already set. When the deploy finishes, open `https://<service>.onrender.com/api/health`; it should return `{"status":"ok",...}`.
2. **Frontend on Vercel.** **Add New > Project**, import the same repository, set **Root Directory** to `frontend` (Vercel detects Vite: build `npm run build`, output `dist`), and add the environment variable `VITE_API_BASE_URL` = `https://<service>.onrender.com/api`. Deploy.
3. **Connect them.** In Render, set `CORS_ORIGIN` to the Vercel production URL, e.g. `https://<project>.vercel.app` (origin only, no path or trailing slash). Saving restarts the service.
4. **Verify end to end** on the Vercel URL: sign in, create an order with only product, quantity and due date, start it, and check that its score updates. Signing out and back in, and a wrong password, should behave as locally.
5. **Record the URLs** in [Live deployment](#live-deployment), only after step 4 passes.

Vercel preview deployments get their own URLs. To use them, add each one to `CORS_ORIGIN` (comma-separated).

### Production notes

- **Free plan data is temporary.** Render's free web services have no persistent disk: the SQLite file is lost on every redeploy and restart, and when an idle service spins down after 15 minutes. The service then starts with the 9 sample orders again (`SEED_ON_EMPTY=true`) and recreates the sign-in account from its settings. For lasting data, use a paid instance with a persistent disk and set `DB_PATH` to a file on it, or move to PostgreSQL.
- **Cold starts.** After spinning down, the first request takes up to about a minute while the service starts.
- **Rate-limit IPs.** `TRUST_PROXY=1` assumes one Render proxy in front of the service, which is the common setup but not something Render documents. If sign-in attempts from different people end up sharing one limit, check the `X-Forwarded-For` chain and adjust. The failed-attempt counters live in memory, so they also reset whenever the service restarts or spins down.

### Deployment rehearsal

Because no hosting account was available, the deployed setup was rehearsed on one machine on 2026-12-03:

- The frontend was built with `VITE_API_BASE_URL` pointing at a different origin and served with `vite preview`.
- The API ran with `NODE_ENV=production`, `CORS_ORIGIN` set to the frontend's origin only, `TRUST_PROXY=1` and a fresh database.

In a real browser, these all worked:

- a wrong password is rejected, the correct one signs in;
- orders load cross-origin with the token;
- an order created from the brief's three fields appears with its score;
- `PATCH /api/orders/:id` starts it and the score rises by 5;
- a reload keeps the session;
- a tampered token sends the user back to sign-in with the reason;
- sign-out clears the session;
- the layout works at 375 px and 1366 px wide.

From the command line:

- requests with no token or a forged token got `401`;
- a preflight from another origin got no CORS approval.

This does not replace testing the real deployment (step 4).

---

## Scalability considerations

**Implemented in this repository** (each item is in the code and covered by tests), built to stay fast with thousands of orders:

1. **Pagination on the server.** `GET /api/orders` returns one page (25 rows by default, at most 100) plus totals, never the whole table.
2. **KPIs computed on the server**, so the client never needs every row for the summary cards or status counts.
3. **Fewer, cheaper requests.** Search waits for a 300 ms pause in typing, and responses to superseded requests are dropped.
4. **Indexed lookups** on `status`, `due_date` and `priority_tier`, and on order numbers through the `UNIQUE` index (numbers are stored uppercase, so no `LOWER()` scan).
5. **Bounded input.** Page size is capped at 100, bodies at 1 MB, and the status filter list is trimmed before validation, so no single request can force an oversized response.
6. **A stateless API.** Sessions are signed tokens, not server memory, so more API instances can be added without sticky sessions (once the database is shared; see below).

### Measurements

Measured on 2026-12-03 with Node 24.14.0, an in-memory SQLite database filled by the bulk seeder, and real HTTP requests on localhost; each figure is the median of 7 requests. These were taken before sign-in was added; requests now also verify one HS256 token signature, which was not re-measured.

| Orders in database | Page 1 (25 rows) | `status=pending` | `search=flange` | Response size |
| --- | --- | --- | --- | --- |
| 10,000 | 48 ms | 65 ms | 50 ms | 14 KB |
| 50,000 | 268 ms | 300 ms | 275 ms | 14 KB |
| 100,000 | 542 ms | 614 ms | 549 ms | 14 KB |

Before pagination, the unfiltered list at 10,000 orders was a **5,036 KB** response; it is now **14 KB**, and the browser renders 25 rows.

### Where this design stops scaling, and what comes next

Response size no longer grows with the data, but server time does. The service reads every matching row and scores it in JavaScript, because the score depends on today's date and the formula lives in one place. That is fine into the tens of thousands of orders and reaches about half a second at 100,000. **Everything below is a recommendation. None of it is implemented**, and the "Extending to microservices" section after it is likewise a design proposal, not code. In order of value:

1. **Store the priority score in a column**, recomputed on every write and by a nightly job (urgency changes daily). Then sort and page in SQL (`ORDER BY … LIMIT`, or keyset pagination for deep pages) with a composite index on `(status, priority_score)`.
2. **Compute KPIs with `GROUP BY` queries** instead of loading rows, and use an FTS5 (or PostgreSQL full-text) index for search.
3. **Move to PostgreSQL** when more than one API instance or many concurrent writers are needed. SQLite allows one writer at a time; only the repositories change.
4. **Caching.**
   - The built frontend is static files with hashed names, so on a CDN host such as Vercel it caches well with no extra work (not yet confirmed on a live deployment).
   - On the API, the board KPIs suit a short-lived cache (a few seconds, cleared on every write). Use memory for one instance and Redis for several.
   - Order lists stay uncached: they are per-user, authenticated and change often.
5. **Load balancing.** With a shared database, run several identical API instances behind a load balancer (Render scaling, or Nginx / a cloud load balancer) with health checks on `/api/health`. Two pieces of state must move out of process first: the login rate-limit counters (to a Redis store for `express-rate-limit`) and the bootstrap account step (run it once, as a release task).
6. **Live updates** over Server-Sent Events or WebSockets instead of manual refresh, when many people watch the board at once.

### Extending to microservices or a distributed system

Split only when teams or load need it; the layers above are the seams:

- **Identity service** (or a managed identity provider) issues tokens signed with an asymmetric key (RS256/EdDSA) and publishes its public keys (JWKS). Every other service verifies tokens locally, so no shared secret is needed.
- **Orders service** owns orders and the status lifecycle, with its own PostgreSQL database. It publishes events such as `order.created` and `order.status_changed` through a broker (RabbitMQ, Kafka or NATS). An outbox table ensures an event is sent if, and only if, the change was saved.
- **Scheduling/scoring service** consumes those events, maintains scores and per-workstation queues, and runs the nightly re-score. This is also where a learned model could later replace the rule weights without touching the Orders service.
- **Notifications service** alerts planners about orders that are at risk or overdue.
- **An API gateway** in front handles TLS, routing, rate limiting and token checks, and adds request IDs for tracing across services (OpenTelemetry).
- **Reliability:** idempotency keys on create requests, retries with back-off, and dashboards and alerts per service.

---

## Assumptions

- **The brief's "toggle between Pending and In Progress" is covered by the lifecycle.** Pending moves to In Progress with **Start**; an order that has started can't go back to Pending, because that would erase the fact that work began. To pause, use **Hold**, then **Resume**. `PATCH /api/orders/:id` changes the status as the brief specifies.
- **SKU and workstation are optional.** The brief's form has product, quantity and due date only, so those three (plus the defaulted tier) are all an order needs. A SKU or workstation, if given, is still validated. Orders without a workstation show as "Unassigned".
- **One site, one time zone.** Due dates are calendar dates compared in UTC, so an order becomes overdue at UTC midnight.
- **Past due dates are allowed** when creating an order, for example to record backlog. The form warns but doesn't block it.
- **One sign-in account, one role.** The account comes from `AUTH_USERNAME` / `AUTH_PASSWORD`; anyone signed in can create, change and delete orders. There is no self-registration or password reset in the UI.
- **Editing details is API-only.** The dashboard covers creating, changing status and deleting; `PATCH /api/orders/:id` can also edit an open order's details but has no form yet.
- **Completed and cancelled are final**, and **deleting is permanent** (no soft delete or audit trail).

## Known limitations and trade-offs

- **Deployment was tested once, by hand.** The sign-in, create, start, reload, delete and sign-out flow passed on the live Vercel and Render apps on 2026-12-04 (see [Live deployment](#live-deployment)), but there is no automated test against the deployed apps, and only Chromium was used.
- **Signing out doesn't revoke the token, and neither does changing the password.** Tokens are stateless, so a stolen token works until it expires (8 hours by default). Mitigations available today: a shorter `JWT_TTL_MINUTES`, or changing `JWT_SECRET` to end every session at once. A token version stored per user (checked on each request), or short-lived access tokens with refresh tokens, would close the gap.
- **The token is readable by page scripts** (`sessionStorage`). The app renders no untrusted HTML (no `v-html`; Vue escapes all text), which is the main defence. An `httpOnly` cookie would hide it from scripts but needs CSRF protection and cross-site cookie settings between Vercel and Render; a Content-Security-Policy header on the frontend host would add defence in depth.
- **Temporary data on Render's free plan** and **unverified proxy hop count** (see [Production notes](#production-notes)).
- **Dependency advisories** (`npm audit`, re-run 2026-12-04 with the same results):
  - **`zod` 3.25** (backend, production): [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5), rated high: a huge array sent to an array schema with no length limit makes Zod record one issue per bad element. The fix is only in Zod 4.6.6+, a major upgrade that changes the error-message API used throughout the schemas. Here the only array schema is the status filter, whose values are de-duplicated and cut to 7 before Zod runs, and Node rejects URLs over 16 KB. Upgrading to Zod 4 is the clean fix.
  - **Test tooling only** (`tinypool` critical; `@vitest/mocker`, `glob`, `minimatch` moderate) comes from Vitest 3 and its coverage and test-utils dependencies. None of it is in the running API or the built frontend; the fix is the Vitest 5 major upgrade.
  - The frontend's production dependencies have no advisories, and the auth packages (`jose`, `bcryptjs`, `express-rate-limit`) have none.
- **Accessibility is partly checked.** Contrast and layout were measured by script and keyboard behaviour was tried in a real browser (Chromium only). There has been no screen-reader test, no axe/Lighthouse audit, and no check in Safari or Firefox. In Safari, focus may not return to the button that opened the confirmation dialog, because Safari does not focus a button on click.
- **No automated end-to-end browser tests.** The main flows are covered by component, store and app-level tests with a mocked network, and were checked by hand in a real browser (see [Deployment rehearsal](#deployment-rehearsal)).

---

## Testing

```bash
cd backend && npm test             # or: npm run test:coverage
cd frontend && npm test            # or: npm run test:coverage
```

| Suite | Tests | Statements / branches |
| --- | --- | --- |
| Backend | 241 (9 files) | 97.7% / 94.7% |
| Frontend | 221 (16 files) | 97.5% / 92.1% |

Both suites were run on 2026-12-04 with `npm run test:coverage` (Node 24.14.0); every test passed. The frontend `vite build` also succeeds. Coverage is measured by the v8 provider over `src/`, excluding `main.js`.

**Continuous integration:** [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs the same checks on GitHub Actions for every push to `main` and every pull request: `npm ci` and `npm test` for the backend, and `npm ci`, `npm test` and `npm run build` for the frontend, on Ubuntu with Node 24.14.0 (the version production runs). It needs no secrets.

**Strategy:** test each rule where it lives, then test the seams.

- **Unit tests** cover the pure parts:
  - the status lifecycle;
  - the priority score: every factor table, the bands, and that a bigger quantity or closer deadline never lowers the score;
  - pagination;
  - configuration checks;
  - form validation.
- **Service tests** run the business rules against an in-memory SQLite database. They cover transitions, scoring and the timestamps recorded on start and completion, atomic combined updates, and the startup account: created, unchanged on restart, re-hashed when the password changes.
- **HTTP integration tests** (Supertest, in-memory SQLite, fixed clock) cover:
  - every endpoint, status code and error code;
  - sign-in: response shape, wrong password vs unknown user, rate limit;
  - every order endpoint rejecting a missing, expired, tampered, wrongly signed, `alg: none`, wrong-audience or deleted-user token;
  - validation edge cases.
- **Frontend tests** (jsdom) cover:
  - the HTTP client: the token header, and which 401s end the session (a late 401 for an earlier token does not);
  - both Pinia stores: session restore, expiry timer, sign-out, and ignoring replies that arrive after their session has ended;
  - each component: rendering, accessibility attributes and events, including the confirmation dialog (confirm, keep, Esc, a double click acting once, focus return), the summary cards (a click sets the status filter, a second click clears it) and the toolbar;
  - the date helpers (a `YYYY-MM-DD` date is never shifted by time zone);
  - app-level flow tests: signed-out view, sign-in, reload, sign-out, and an expired session returning to sign-in.
- **Manual checks** in a real browser against a production-mode build, as described in [Deployment rehearsal](#deployment-rehearsal).

## AI Usage Log

**Tool:** Claude Code (Anthropic's command-line coding assistant) for every recorded task below. The session records show Claude Opus 5.5 doing the work, Claude Sonnet 5.5 for the documentation review in task 7, and Claude Haiku 5.5 only for a few small automatic helper calls. No other AI tool (ChatGPT, Copilot or similar) appears in the records on this machine.

**Where the evidence is.** [`docs/ai-usage-log.md`](docs/ai-usage-log.md) holds the full log: each prompt word for word (typos included), what the AI did, what the author decided and what was verified. Prompts longer than a few lines are quoted in full there, not here, to keep this README readable. The prompts and replies below come from the saved session transcripts. The log keeps summaries of the AI's replies, not full transcripts, and nothing here has been reconstructed.

**What is missing, and needs the author.** The first version of the app (backend, frontend, database, tests, commit `ec5c5ca`, 2026-12-03 12:33) was built before any recorded session. **Its prompts and the AI's replies were not kept on this machine, so none are shown and none are invented.** If that work was done with an AI tool, the author needs to supply the original prompts and replies (from the chat history of whichever tool was used). Task 1 describes that code only as it exists in the repository.

| # | When (local time) | Task | Prompt (start of the author's own words) | How the output was used | What was verified |
| --- | --- | --- | --- | --- | --- |
| 1 | before 2026-12-03 12:33 | Initial build: layered Express and `node:sqlite` API, Vue and Pinia frontend, tests | _not recorded_ | Became baseline commit `ec5c5ca`; the author reviewed it | The test suites; later reviews in tasks 3 to 5 |
| 2 | 2026-12-03 13:10 to 13:48 | Getting the app to run: a PowerShell script-policy error and a duplicate project folder | "why i cant run my backend and frontend server i already follow the readme.md file given" | Author kept `Production-Order-Dashboard-1` and ran the AI's `npm.cmd` / execution-policy fix | Both servers started, both `npm install`s complete |
| 3 | 2026-12-03 14:06 to 15:24 | Full review against the brief, then fixes: search wildcards, natural order-number sort, duplicate detection, server-side pagination, form accessibility, bulk seeder | "Please conduct a thorough review of my existing Production Order Dashboard implementation…" (run through `/ecc:plan`), then "proceed with make no mistake 1. yes 2. build it on the server …" | Author answered five questions (e.g. server-side pagination, keep accepting past due dates) and left changes uncommitted for review; the AI's `zod` 4 upgrade was deferred | Each fix started from a failing test; both suites with coverage; `vite build`; endpoints exercised with curl on 5,000 orders; browser walkthrough. A separate reviewer agent found three issues, all reproduced and fixed |
| 4 | 2026-12-03 from 19:26 | Brief compliance and the three optional features: optional SKU/workstation, `PATCH /api/orders/:id` for status, JWT sign-in, priority-score display, deployment files | The pasted assignment brief with "2. yes write with details 3. dont commit yet after done all the part make no mistake", then "implement this Please implement ALL THREE optional features…" | Author chose JWT login and "Prepare it, you deploy"; the AI did not deploy | 241 backend and 180 frontend tests passed at that point; local deployment rehearsal in a browser; reviewer found one medium and two low issues, fixed with tests first |
| 5 | 2026-12-04 02:37 to 02:54 | Drafting the git commit message for the sign-in, pagination and deployment work, and the commit commands | "concise it too long just keep important one"; "how to git commit all command" (the opening request is not in the saved transcript text) | Author committed it as `30a75fc` | The AI ran both test suites to quote real test counts before writing the message |
| 6 | 2026-12-04 12:36 to 16:13 | UI/UX redesign: analysis and plan first, then implementation (design tokens, summary cards, toolbar, confirmation dialog, responsive cards, sticky header), then browser checks and fixes | "Use the **UI/UX Pro Max skill** to thoroughly analyse my existing dashboard…" ("Do not modify any files during the analysis phase"); then "1. option a 2. add on the new features 3. ok make no mistake"; then "continue previous frontend design with details and make no mistake" | Author approved row-action option A, the extra features and test-wording changes; committed as `4e3c68d` | 221 frontend tests, `vite build`, overflow and contrast checks in a real browser at 320 to 1440 px; a reviewer agent found no regressions. Four layout and accessibility bugs found only in the browser were fixed (see [Accessibility](#frontend)) |
| 7 | 2026-12-04 from about 16:30 | This documentation review (README accuracy, deployment status, this log) | "I want you to conduct a thorough review of my existing project and update the documentation…" | README corrected and extended; see the commit that adds this section | Every technical claim re-checked against the code; both suites re-run (241 and 221 passing); `npm audit` re-run; live API probed; deployed Vercel app tested end to end in a browser; see [Testing](#testing) and [Live deployment](#live-deployment) |
| 8 | 2026-12-04 from about 20:35 | Resuming after a code review: checking that sorting covers every page, not just the one shown (it does, so no change), then adding CI | "run back previous session that havent finish yet"; then "yes and make no mistake" | Author approved the plan (check sorting first, then CI with no new dependencies); the AI committed nothing | The workflow's commands on a fresh clone (241 and 221 passing, build succeeds), again with `TZ=UTC`; import file-name case checked for Linux; workflow file parsed. Its first run on GitHub happens when the author pushes |

### Notes on accuracy

- **Where the AI was wrong, or was overruled.** It proposed upgrading `zod` to 4.x (deferred), a one-line action row on narrow screens (reverted: it hid Cancel and Delete at 1,024 px) and, in the redesign plan, a screen-reader check and an axe audit that were then not run (so they are listed under [Known limitations](#known-limitations-and-trade-offs) and not claimed). During the redesign review, its own browser checks found that the table was cut off at 1,024 px and that an error message covered the pagination buttons; both were fixed and re-measured.
- **Rejected or deferred proposals.** Deploying from the AI session (needs accounts in the author's name), an `httpOnly` cookie for the token, and token revocation. Reasons are in `docs/ai-usage-log.md`.
- **Prompts hold no secrets.** The sign-in values in this repository are local examples only.

## Troubleshooting

- **`Invalid configuration:` on startup:** the message lists each problem. Usually `JWT_SECRET` is missing or shorter than 32 characters, or `AUTH_USERNAME` is set without `AUTH_PASSWORD`. Compare `backend/.env` with `.env.example`.
- **"Incorrect username or password." locally:** the password is whatever `AUTH_PASSWORD` was when the API last started. Restart the API after editing `.env`.
- **The deployed app can't reach the API**, or the browser console shows a CORS error: check that `VITE_API_BASE_URL` ends in `/api`, that the frontend was redeployed after setting it (it is built in), and that `CORS_ORIGIN` on Render is exactly the frontend's origin.
- **An error mentioning `node:sqlite`:** Node is older than 22.13. Check with `node -v` and upgrade.
- **Port 3001 or 5173 already in use:** set `PORT` in `backend/.env` and update the proxy target in `frontend/vite.config.js`. If the frontend runs on another port, also update `CORS_ORIGIN`.
- **Start again with clean data:** stop the API, then run `npm run seed:reset` in `backend/`.
