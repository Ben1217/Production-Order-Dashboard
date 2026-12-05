# Production Order Dashboard

A shop-floor dashboard for scheduling and tracking production orders. Planners sign in, create and edit orders, see them ranked by a rule-based priority score (and, for each order, how its score was reached), record the units produced against each order's plan, filter, search and page through thousands of orders, export the matching orders to a CSV file, and move each order through an enforced status lifecycle. Every change to an order is kept in its history.

- **Backend:** Node.js, Express 4, Zod validation, JWT sign-in (`jose`, `bcryptjs`, `express-rate-limit`). Orders are stored in PostgreSQL (`pg`) when `DATABASE_URL` is set, as on Render, and otherwise in a local SQLite file through the built-in `node:sqlite` module.
- **Frontend:** Vue 3 (Composition API), Pinia, Vite
- **Tests:** Vitest on both sides (Supertest for HTTP, `@vue/test-utils` for components). The backend's database tests (services, HTTP API, migrations, SQL clients, seeding) run twice: on SQLite and on PostgreSQL (PGlite: PostgreSQL compiled to WebAssembly, running inside the test process).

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

**Not on the live apps yet (2026-12-05).** Production tracking, order editing, order details and history, the dashboard insights, CSV export and PostgreSQL storage are in this repository and tested locally (see [Testing](#testing)), but are not deployed yet. Until they are, the live API keeps its orders in a SQLite file that Render's free plan loses on every restart (see [Production notes](#production-notes)), so the live data is sample data only.

---

## For non-technical readers

SuDu AI's goal is to automate around 80% of routine operations so people can spend their time on the exceptions. This dashboard takes over one routine job today: deciding what to work on next. Instead of a planner re-sorting a spreadsheet every morning, each open order gets a priority score worked out from how urgent it was marked, how close (or past) its due date is, how large it is and whether work has already started. The list re-ranks itself every time it loads, so the most pressing job is always at the top. Status changes follow fixed rules, so a finished order can never reappear as waiting, and every entry is checked before it is saved. The score is a transparent set of rules, not a trained AI model: anyone can open "What does priority mean?", or any order's details, and see exactly why an order ranks where it does, and planners keep the final say. The board also shows how much of each order has been made, points out the orders that need attention, keeps a history of every change, and exports any filtered list to a spreadsheet. The same data and rules are the groundwork for the next steps: flagging orders likely to miss their date, proposing a schedule for each workstation, and later tuning the score with the plant's own history.

---

## Quick start

### Prerequisites

- **Node.js 22.13 or newer.** The backend uses the built-in `node:sqlite` module, which runs without a flag from 22.13. Tested on Node 24.14.0.
- **npm 10 or newer.**

No database server is needed locally. The SQLite file is created at `backend/data/production-orders.db` on first start, and the versioned migrations in `backend/src/db/migrations.js` create the tables, or bring an older database up to date without losing its orders. To use PostgreSQL instead, set `DATABASE_URL` (see [Configuration](#configuration)).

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
| `DATABASE_URL` | no | — | PostgreSQL connection string (`postgres://…` or `postgresql://…`). When set, orders are kept in PostgreSQL and `DB_PATH` is ignored. On Render the Blueprint fills it in. For a database reached over the internet, add `?sslmode=verify-full` (encrypted, with the server's certificate checked). |
| `DB_PATH` | no | `./data/production-orders.db` | SQLite file, relative to `backend/`, used when `DATABASE_URL` is not set. `:memory:` gives a throwaway database. |
| `SEED_ON_EMPTY` | no | `true` | Add the 9 sample orders on startup when the database has no orders. Existing orders are never replaced. |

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
| `npm run db:copy-to-postgres -- --from <file>` | Copy the orders, their history and the sign-in accounts from a SQLite file into an empty PostgreSQL database named by `DATABASE_URL` (see [Moving existing data to PostgreSQL](#moving-existing-data-to-postgresql)) |
| `npm test` | Run all backend tests |
| `npm run test:coverage` | Run the tests with a coverage report |

The seed scripts work on the database the API uses: PostgreSQL when `DATABASE_URL` is set, otherwise the SQLite file.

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
| **PostgreSQL in production, SQLite locally** | Both are real SQL databases with transactions, constraints and indexes. On Render the orders live in a managed PostgreSQL database (through `pg`), which survives restarts and redeploys; a file on Render's free web service does not. Locally, SQLite (built into Node 22.13+ as `node:sqlite`, nothing to install or compile) keeps setup to two `npm install`s. Both sit behind one small `SqlClient` interface (`all`, `get`, `run`, `exec`, `transaction`), the SQL is written to run on both, and the database tests run on both. |
| **Versioned migrations, no migration library** | `backend/src/db/migrations.js` lists each schema change once, with a SQLite and a PostgreSQL version. On startup the API applies, in one transaction, every migration not yet recorded in the `schema_migrations` table, so an existing database is upgraded in place and keeps its rows. On PostgreSQL an advisory lock stops two starting instances from migrating at the same time. Three migrations did not justify a dependency. |
| **Express 4** | Small, well understood, and enough for a JSON API: routing, middleware and one error handler. |
| **Zod** | One schema per request shape gives both validation and clear, field-level messages (`details[].path`) that the form shows beside each field. Schemas are strict, so unknown fields are rejected instead of silently ignored. |
| **`jose`** | Standards-based JWT signing and verification with no dependencies. Verification pins the algorithm (HS256) and checks issuer, audience, expiry and required claims. |
| **`bcryptjs`** | bcrypt password hashing (cost 12) in plain JavaScript, so it installs on any host without build tools. |
| **`express-rate-limit`** | Limits failed sign-in attempts per client IP to slow password guessing. |
| **Vue 3 + Pinia** | As requested. Pinia stores own the order list, the order open in the detail panel, and the session; components stay presentational and easy to test. |
| **Vite + Vitest** | Fast dev server with an API proxy, and a test runner that shares the same config. |
| **`cors`, `dotenv`** | `cors` applies the `CORS_ORIGIN` allow-list; `dotenv` loads `backend/.env` for local runs (values already in the environment win). |
| **No CSV library** | The export needs quoting, a byte-order mark for Excel and a guard against formula injection: about 30 lines in `backend/src/utils/csv.js`, with their own tests. |
| **No UI or chart library** | Small hand-written components on a shared set of design tokens (`frontend/src/styles/`), the bar charts included, keep the production build at about 57 KB of gzipped JavaScript and 8 KB of CSS (`vite build`, 2026-12-05), and avoid fighting a library's markup for ARIA. |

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
      │  parameterised SQL through one SqlClient interface
      ▼
  PostgreSQL (when DATABASE_URL is set, as on Render)
  or a SQLite file (backend/data/production-orders.db, the local default)
      tables: production_orders, order_activity, users, schema_migrations
      schema: versioned migrations in backend/src/db/migrations.js
```

- **The frontend** only talks to the API, through `api/httpClient.js`. It never touches the database, and it keeps no copy of the business rules: the API sends each order's score, level, overdue flag and allowed status changes.
- **The API** validates every request, enforces the status lifecycle and the production-quantity rules, computes the priority score on every read, records each change in the order's history and returns one JSON error shape. Everything except `/api/health` and `/api/auth/login` needs a token.
- **The database** is PostgreSQL when `DATABASE_URL` is set, otherwise a SQLite file. On every start the API applies any migration the database has not had yet (see [Technical choices](#technical-choices)), then adds 9 sample orders if it has none. Each change to an order is saved together with its history entries in one transaction; on PostgreSQL the order's row is locked first, so two simultaneous changes to one order cannot interleave. The deployed variant of this picture is under [Deployment](#deployment).

### Backend: a layered request flow

```text
HTTP request
  → app.js                               CORS, JSON body limit, routes
  → middleware/requireAuth.js            every /api/orders route: verify the Bearer token, else 401
  → routes/*.routes.js                   map URLs to controller methods (login is rate-limited)
  → controllers/*.controller.js          validate params, query and body with Zod; shape the response
  → services/*.service.js                business rules: transitions, scoring, sorting, paging, KPIs, sign-in
  → repositories/*.repository.js         parameterised SQL, nothing else
  → db/sqliteClient.js, db/postgresClient.js   one SqlClient interface over node:sqlite or pg

Any thrown error → middleware/errorHandler.js → { "error": { "code", "message", "details" } }
```

- **Configuration is read once** (`config/env.js`) and passed in. `createApp({ db, authService, nowFn, corsOrigins, trustProxy, loginRateLimit })` never reads environment variables, so tests build the app around an in-memory SQLite or PGlite database, a fixed clock and a test signing key.
- **Domain modules** (`domain/statusTransitions.js`, `domain/priorityScore.js`, `domain/production.js`, `domain/dashboard.js`, `domain/pagination.js`) are pure functions with no HTTP or database imports: the lifecycle, the score and its explanation, production progress, the due-date filter and the attention list, and paging.
- **SQL lives only in the repositories, the migrations and the database tools** (`db/seed.js`, `db/copyToPostgres.js`). It is written to run on both databases (the PostgreSQL client turns `?` placeholders into `$1, $2, …`); the few PostgreSQL-only steps, such as row and advisory locks, check `db.dialect`.

### Frontend

- **`api/httpClient.js`** is the only code that calls `fetch`. It adds `Authorization: Bearer <token>`, turns every failure into an `ApiError` with a message the UI can show, and reports any 401 so the session can end.
- **`stores/auth.js`** holds the session (token, username, expiry), signs in and out, signs the user out by itself when the token expires, and restores the session after a page reload.
- **`stores/orders.js`** owns filters, the current page, loading and error state, every order action and the CSV export. It debounces search by 300 ms, ignores responses to superseded requests, and is reset whenever the session changes, so nothing from one session shows in the next.
- **`stores/orderDetail.js`** owns the order open in the detail panel: it loads the order and its history, saves edits and produced units, and is cleared when the session ends.
- **Components:** `App.vue` (shows the sign-in form or the dashboard, and the message toasts), `LoginForm`, `KpiSummary` (board-wide summary cards that double as status and due-date filters), `DashboardInsights` (orders needing attention, a status chart, and planned versus produced units by workstation, drawn with `BarList` and `ProgressBar`), `OrderToolbar` (search, status, planner-priority and due-date filters), `OrderForm` (creating, and editing inside the detail panel), `OrderTable`, `OrderDetailPanel` (every detail of one order, with `ProgressBar`, `RecordProductionForm`, `PriorityBreakdown` and `ActivityTimeline`), `StatusToggleButton` (row actions), `StatusBadge`, `StatusFilter`, `PriorityScoreHelp`, `PaginationControls` and `ConfirmDialog` (the in-app confirmation for cancelling or deleting).
- **Styling:** no UI library. Colours, type sizes, spacing and control sizes are CSS custom properties in `src/styles/tokens.css`; shared buttons, inputs and focus styles are in `src/styles/base.css`; each component adds only its own scoped CSS.
- **Dates and times** are formatted by `utils/formatDate.js` with fixed month names, parsing `YYYY-MM-DD` by text rather than `Date`, so a due date can never shift by a day with the viewer's time zone.

**Layouts.** From 1280 px the order list is a full table with a sticky header. From 1024 to 1279 px the Workstation column moves into the product cell so every column still fits. Below 1024 px each order becomes a card (the table keeps its ARIA table roles and a hidden header row for screen readers) with a "Sort by" control in place of the column headers. The summary cards go from six in a row to three per row on tablets and two on phones. The production insights sit three across from 900 px and stack below that. The order detail panel opens on the right, 40rem wide, and takes the full width on small screens.

**Accessibility, as built and as checked.** Labelled fields with errors beside them and focus moved to the first problem; alerts and status messages in live regions; `aria-sort` on sortable columns; priority levels written out as words, not colour alone; a modal confirmation dialog (focus starts on the safe "Keep order" button, Esc cancels, focus returns to the button that opened it); visible keyboard focus. On 2026-12-04, at 320 to 1440 px, a script measured text contrast on the sign-in page, the dashboard, the new-order form with errors, the open status filter, a selected summary card, the dialog and both message types (about 1,650 element checks across 10 page states, none under the WCAG AA minimum of 4.5:1), and the layouts were checked for sideways overflow, including with every field at its maximum length. **Not done:** a screen-reader test (NVDA, VoiceOver) and an automated axe or Lighthouse audit. The detail panel and insights added on 2026-12-05 were checked in a browser at 320, 1,024 and 1,440 px for sideways overflow and console errors; their text contrast has not been measured by script.

### Project layout

```text
├── README.md
├── render.yaml                          # Render Blueprint: the API and its PostgreSQL database
├── .github/workflows/ci.yml             # CI: both test suites and the frontend build, on every push and PR
├── docs/ai-usage-log.md                 # How AI assistance was used, with the prompts
├── backend/
│   ├── .env.example
│   ├── src/
│   │   ├── app.js                       # Express app factory (testable without a port)
│   │   ├── server.js                    # Entry point: config, database, seed, sign-in account, shutdown
│   │   ├── config/env.js                # Reads and validates every environment variable
│   │   ├── config/database.js           # Opens PostgreSQL (DATABASE_URL) or SQLite, then migrates
│   │   ├── db/sqliteClient.js           # SqlClient over node:sqlite (pragmas, transactions)
│   │   ├── db/postgresClient.js         # SqlClient over a pg pool (placeholders, transactions)
│   │   ├── db/migrations.js             # Versioned schema changes, for both databases
│   │   ├── db/copyToPostgres.js         # One-off copy of a SQLite database into PostgreSQL
│   │   ├── db/seed.js                   # Sample and bulk seed data, CLI flags
│   │   ├── domain/                      # statusTransitions, priorityScore, production, dashboard, pagination
│   │   ├── validation/                  # Zod schemas: order.schemas, auth.schemas
│   │   ├── repositories/                # orders, activity (order history), users
│   │   ├── services/                    # orders (rules, history, export), auth (bcrypt + JWT)
│   │   ├── controllers/                 # orders (including the CSV columns), auth
│   │   ├── routes/                      # orders, auth (rate-limited login)
│   │   ├── middleware/                  # requireAuth, errorHandler, asyncHandler
│   │   └── utils/csv.js                 # CSV writing: quoting, formula-injection guard
│   └── tests/                           # unit, database, service and HTTP tests; helpers/
└── frontend/
    ├── .env.example
    ├── vite.config.js                   # Dev proxy and test/coverage settings
    ├── src/
    │   ├── App.vue, main.js
    │   ├── api/                         # httpClient, ordersApi, authApi
    │   ├── stores/                      # orders, orderDetail, auth
    │   ├── components/                  # LoginForm, KpiSummary, DashboardInsights, BarList, OrderToolbar,
    │   │                                # OrderForm, OrderTable, OrderDetailPanel, ProgressBar,
    │   │                                # RecordProductionForm, PriorityBreakdown, ActivityTimeline,
    │   │                                # StatusToggleButton, StatusBadge, StatusFilter, PriorityScoreHelp,
    │   │                                # PaginationControls, ConfirmDialog
    │   ├── constants/                   # orderStatuses, priorityTiers, priorityBands, orderFieldRules, dueFilters, pagination
    │   ├── styles/                      # tokens.css (design tokens), base.css (buttons, inputs, focus)
    │   └── utils/                       # orderForm.js (validation, payloads, server-error mapping), formatDate.js,
    │                                    # activity.js (wording of history entries), download.js (saves the CSV)
    └── tests/                           # components, stores, API client, app flows, form, date and history helpers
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

A **transparent, rule-based score**, not a trained machine-learning model. It lives in `backend/src/domain/priorityScore.js` as small tables of points that can be tuned, or extended with a new factor, without touching the calculation. The same rules are shown in the dashboard under "What does priority mean?", and each order's detail panel lists the points it received for each factor (`priority_breakdown`, see [Order details and history](#order-details-and-history-get-apiordersid-get-apiordersidactivity)).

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
| `GET` | `/api/orders` | One page of orders, with pagination info, board KPIs and dashboard insights |
| `GET` | `/api/orders/export.csv` | Every order matching the list's filters, as a CSV file |
| `GET` | `/api/orders/:id` | A single order, with its priority score breakdown |
| `GET` | `/api/orders/:id/activity` | The order's history, newest first |
| `POST` | `/api/orders` | Create an order (always starts as `pending`) |
| `PATCH` | `/api/orders/:id` | **Update the status** (`{ "status": "in_progress" }`), edit an open order's details, and/or record units produced |
| `PATCH` | `/api/orders/:id/status` | Same status change, kept as an alias |
| `DELETE` | `/api/orders/:id` | Delete an order (`204 No Content`) |

### Listing orders: `GET /api/orders`

| Parameter | Values | Default |
| --- | --- | --- |
| `status` | `all`, one status, a comma-separated list, or a repeated parameter. Duplicates are ignored; `all` anywhere means every status. | `all` |
| `priority_tier` | `all`, `low`, `normal`, `high`, `urgent` | `all` |
| `workstation` | Exact name, case-insensitive | — |
| `search` | Text found in the order number, product, SKU or workstation; case-insensitive. `%` and `_` match literally. Up to 100 characters. | — |
| `due` | `all`; `overdue` (past its due date and not finished); `due_soon` (not finished, due today or within the next 7 days) | `all` |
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
      "completed_quantity": 42,
      "remaining_quantity": 78,
      "progress_percent": 35,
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
    "dueSoonCount": 556,
    "averagePriorityScore": 53,
    "byStatus": { "pending": 1667, "in_progress": 1111, "on_hold": 556, "completed": 1111, "cancelled": 555 }
  }
}
```

`summary` describes the whole board whatever the filters are, except `filteredTotal`, which counts the orders that match them. The table's **Order ID** column shows `order_number`; the numeric `id` is what the URLs use. (The figures are those of `npm run seed:bulk`, scored as of 2026-12-03; `attention` and `production` are left out here and shown below.)

Each order carries its production progress: `completed_quantity` (units made so far), `remaining_quantity`, and `progress_percent`, rounded down so that 100 means every planned unit was made. `dueSoonCount` counts the open orders due today or in the next 7 days. The dashboard's insights come from two more summary fields, shown here for the 9 sample orders on 2026-12-05 (lists cut to their first entry):

```json
{
  "attention": {
    "count": 4,
    "orders": [
      {
        "id": 1,
        "order_number": "PO-2026-1001",
        "product_name": "CNC Aluminum Motor Housing",
        "status": "in_progress",
        "due_date": "2026-12-04",
        "days_until_due": -1,
        "priority_score": 100,
        "priority_band": "critical",
        "progress_percent": 35,
        "reasons": ["overdue", "critical"]
      }
    ]
  },
  "production": {
    "plannedUnits": 1625,
    "completedUnits": 311,
    "remainingUnits": 1314,
    "completionPercent": 19,
    "byWorkstation": [{ "workstation": "SMT Line 1", "plannedUnits": 500, "completedUnits": 0, "orderCount": 1 }]
  }
}
```

- **`attention`** counts every open order that is overdue, on hold or in the Critical band, and lists the 5 most urgent (highest score, then earliest due date) with the reasons.
- **`production`** compares planned and produced units over every order except cancelled ones, in total and per workstation (largest plan first).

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

Two rules come from PostgreSQL and apply on SQLite too, so both databases give the same `400 VALIDATION_ERROR` instead of a database error. First, text cannot contain the NUL character (U+0000). This covers the text fields above, the sign-in username, and the `search` and `workstation` filters. Second, an order id in a path must be a whole number from 1 to 2,147,483,647, the range of PostgreSQL's `INTEGER`.

### Updating an order: `PATCH /api/orders/:id`

Send a new `status`, any of the editable fields above (except `order_number`), the units produced so far (`completed_quantity`), or a combination:

```json
{ "status": "in_progress" }
```

- The status change must be allowed by the [lifecycle](#status-lifecycle); otherwise `409 INVALID_STATUS_TRANSITION`, with `details.allowedTransitions`.
- Starting an order records `started_at` and completing it records `completed_at`.
- A combined update is applied in one statement: if any part is rejected, nothing changes.
- Completed and cancelled orders can't be edited (`409 ORDER_TERMINAL`).
- An empty body returns `400`: `Provide a status or at least one editable field.`
- The response is the updated order with its new priority score.

**Recording production.** `completed_quantity` is the number of units made so far (a running total, not an increment), a whole number from 0 up to the planned `quantity`:

```json
{ "completed_quantity": 45 }
```

- Units can be recorded only once the order has been started, in the same request or earlier; otherwise `409 ORDER_NOT_STARTED`.
- More than the planned quantity is refused (`400`), and so is lowering `quantity` below the units already produced.
- **Completing** an order without `completed_quantity` records the full planned quantity; the dashboard's **Complete** button does this. Sending a count with the completion records a short run instead: `{ "status": "completed", "completed_quantity": 110 }`.
- Completed and cancelled orders can't change (`409 ORDER_TERMINAL`), so their counts are final.

**History.** Each saved change adds entries to the order's history in the same transaction, with the signed-in username: `updated` (each changed field, from and to), `production_recorded` (units from and to) and `status_changed`. Creating an order adds `created`.

### Order details and history: `GET /api/orders/:id`, `GET /api/orders/:id/activity`

`GET /api/orders/:id` returns `{ "order": { … } }`: the fields of the list plus `priority_breakdown`, the points each factor added. For `PO-2026-1001` (urgent, 1 day overdue, 120 units, in progress):

```json
"priority_breakdown": {
  "raw_score": 112,
  "factors": [
    { "factor": "tier", "label": "Priority tier", "points": 65, "explanation": "Urgent tier adds 65 points." },
    { "factor": "due_date", "label": "Due date", "points": 37, "explanation": "Overdue by 1 day: 35 + 2 per day late = 37 points (at most 45)." },
    { "factor": "quantity", "label": "Quantity", "points": 5, "explanation": "120 units add 5 points (log scale: 1 unit adds 0, 1,000,000 units add 15)." },
    { "factor": "status", "label": "Status", "points": 5, "explanation": "In progress adds 5 points." }
  ],
  "note": "The factors add up to 112; scores are kept between 1 and 100, so it counts as 100."
}
```

The breakdown is computed by the same factor function as the score, so the two can't disagree. A completed or cancelled order has no factors, only a note saying why it scores 0.

`GET /api/orders/:id/activity` returns `{ "activity": [ … ] }`, newest first and at most 200 entries, or `404` when the order doesn't exist. One entry:

```json
{
  "id": 10,
  "order_id": 1,
  "event_type": "production_recorded",
  "actor": "planner",
  "details": { "from": 42, "to": 45, "quantity": 120 },
  "created_at": "2026-12-05T08:00:00.000Z"
}
```

Orders that existed before history was added start with one `created` entry by `system`. Deleting an order deletes its history too.

### Exporting: `GET /api/orders/export.csv`

Takes the same filters and sort as the list (`status`, `priority_tier`, `workstation`, `search`, `due`, `sortBy`, `sortDir`) and returns **every** matching order in list order, not one page. The dashboard's **Export CSV** button sends the filters currently applied.

- `Content-Type: text/csv; charset=utf-8` and `Content-Disposition: attachment; filename="production-orders-YYYY-MM-DD.csv"`.
- UTF-8 with a byte-order mark, so Excel shows non-English text correctly; rows end in CRLF; values with commas, quotes or line breaks are quoted.
- A text value starting with `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading `'`, so a spreadsheet shows it as text instead of running it as a formula.
- 20 columns: order number, product, SKU, workstation, priority tier, status, planned, produced and remaining quantity, progress %, due date, days until due, overdue, priority score and band, the started, completed, created and updated times, and notes.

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
| 409 | `ORDER_NOT_STARTED` | Recording produced units on an order that has not been started |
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
                                                        └─▶ Render PostgreSQL (free plan, same region,
                                                            internal connection string)
```

The frontend is static files; it talks to the API directly, cross-origin. The API allows only the origins in `CORS_ORIGIN`. Tokens travel in the `Authorization` header (no cookies), so there is no cross-site cookie or CSRF setup to get wrong.

### Steps

Prerequisite: the repository is pushed to GitHub (or GitLab/Bitbucket).

1. **API and database on Render.** In the Render dashboard choose **New > Blueprint** and select the repository. Render reads `render.yaml`, creates the web service and a free PostgreSQL database (`production-order-db`, in the same region), and gives the service the database's internal connection string as `DATABASE_URL`. It asks for three values:
   - `AUTH_USERNAME` and `AUTH_PASSWORD`: the account reviewers will sign in with. Use a strong password; values containing `change-me` are refused.
   - `CORS_ORIGIN`: enter `http://localhost:5173` for now; the Vercel URL replaces it in step 3.

   `JWT_SECRET` is generated by Render, `NODE_ENV=production`, `TRUST_PROXY=1` and Node 24.14.0 are already set. When the deploy finishes, open `https://<service>.onrender.com/api/health`; it should return `{"status":"ok",...}`. On its first start the API creates the tables and adds the 9 sample orders; its log shows `Database: PostgreSQL (DATABASE_URL).`
2. **Frontend on Vercel.** **Add New > Project**, import the same repository, set **Root Directory** to `frontend` (Vercel detects Vite: build `npm run build`, output `dist`), and add the environment variable `VITE_API_BASE_URL` = `https://<service>.onrender.com/api`. Deploy.
3. **Connect them.** In Render, set `CORS_ORIGIN` to the Vercel production URL, e.g. `https://<project>.vercel.app` (origin only, no path or trailing slash). Saving restarts the service.
4. **Verify end to end** on the Vercel URL: sign in, create an order with only product, quantity and due date, start it, and check that its score updates. Signing out and back in, and a wrong password, should behave as locally. Then restart the API from the Render dashboard and check that the new order is still there.
5. **Record the URLs** in [Live deployment](#live-deployment), only after step 4 passes.

Vercel preview deployments get their own URLs. To use them, add each one to `CORS_ORIGIN` (comma-separated).

**The existing deployment.** The live service was created from an earlier `render.yaml` without a database. Its Blueprint is set to sync `render.yaml` on every push to `main`, so pushing this version asks Render to create the database and set `DATABASE_URL`; the service then restarts on PostgreSQL with the 9 sample orders. Its SQLite data was sample data that Render reset on every restart, so nothing needs copying.

### Production notes

- **Data persistence.** Render's free web services have no persistent disk, so a SQLite file there is lost on every redeploy, restart and idle spin-down (after 15 minutes). That is why the deployed API keeps its data in PostgreSQL: orders, their history and the sign-in account live in the database, not on the instance, so they survive restarts and redeploys. On each start the API applies only new migrations, seeds only an empty database, and re-applies the sign-in account from `AUTH_USERNAME` / `AUTH_PASSWORD`.
- **The free database expires.** See [Database on Render](#database-on-render) below.
- **Cold starts.** After spinning down, the first request takes up to about a minute while the service starts.
- **Rate-limit IPs.** `TRUST_PROXY=1` assumes one Render proxy in front of the service, which is the common setup but not something Render documents. If sign-in attempts from different people end up sharing one limit, check the `X-Forwarded-For` chain and adjust. The failed-attempt counters live in memory, so they also reset whenever the service restarts or spins down.

### Database on Render

The Blueprint uses Render's **free** PostgreSQL plan, the author's choice for this assignment. Its limits, from Render's documentation:

- **It expires 30 days after it is created.** Render then allows 14 days to upgrade it to a paid plan; after that it **deletes the database and all its data**. Render sends an email before each date.
- **No backups**, 1 GB of storage, one free database per workspace, no managed connection pooling, and Render may restart it or run maintenance at any time.

**To keep the data**, upgrade the database to a paid plan before the 30 days are up: in the Render dashboard, or by setting `plan` under `databases:` in `render.yaml` (the smallest paid plan is `0.1c-256mb`) and pushing. Upgrading keeps the database and its data, so the API needs no change. Until then, take your own backups with `pg_dump` and the database's external URL (on the database's page in the Render dashboard):

```bash
pg_dump --format=custom --file=production-orders.dump "<External Database URL>"
```

**Who can connect.** The API uses the database's internal URL, which stays on Render's private network (the Blueprint's `connectionString`). `render.yaml` sets no `ipAllowList`, so Render's default applies: the external URL accepts connections from any IP address that has the database password. Render always encrypts these external connections. To narrow access, add an `ipAllowList` under the database in `render.yaml` with the addresses that need it. With `ipAllowList: []` only the private network can connect, and the copy tool and `pg_dump` above would no longer work from your own machine.

### Moving existing data to PostgreSQL

`npm run db:copy-to-postgres` copies a SQLite database (orders, their history and the sign-in accounts, keeping their ids) into an empty PostgreSQL database:

```bash
cd backend
DATABASE_URL='<postgres URL>' npm run db:copy-to-postgres -- --from ./data/production-orders.db
# PowerShell: $env:DATABASE_URL = '<postgres URL>'; npm run db:copy-to-postgres -- --from ./data/production-orders.db
```

- Without `--from` it reads the API's own SQLite file (`DB_PATH`, default `./data/production-orders.db`). The output names the file it copied from.
- It first brings both databases up to date with the migrations, then copies everything in one transaction and moves PostgreSQL's id counters past the copied rows. It prints how many orders, history entries and accounts it copied.
- The SQLite file is upgraded in place, just as when the API starts on it, so copy the file first if an older version of the API still needs it.
- It refuses when the PostgreSQL database already has orders, so nothing is mixed or duplicated. Run it before the API first starts on that database, or start the API once with `SEED_ON_EMPTY=false` first.
- A sign-in account that PostgreSQL already has (same username) is kept as it is.
- For a Render database, use its external URL with `?sslmode=verify-full` added. Render's documentation suggests `sslmode=require`. In `pg` 8, `require` is treated as `verify-full` and prints a warning, so the two do the same check: the connection is encrypted and Render's certificate is verified. Whether Render's external certificate passes that check has not been tried. If the copy stops with a certificate error, `?uselibpqcompat=true&sslmode=require` keeps the connection encrypted but skips the certificate check, which is weaker.

It is tested against PGlite (`backend/tests/copyToPostgres.test.js`) but has not yet been run against a Render database.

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
6. **A stateless API.** Sessions are signed tokens, not server memory, so more API instances can share the one PostgreSQL database without sticky sessions (two small pieces of in-process state are listed under Load balancing below).

### Measurements

Measured on 2026-12-03 with Node 24.14.0, an in-memory SQLite database filled by the bulk seeder, and real HTTP requests on localhost; each figure is the median of 7 requests. These were taken before sign-in was added; requests now also verify one HS256 token signature, which was not re-measured. Also not re-measured: PostgreSQL, and the attention and production figures the summary has computed since 2026-12-05 (a few more passes over the same rows).

| Orders in database | Page 1 (25 rows) | `status=pending` | `search=flange` | Response size |
| --- | --- | --- | --- | --- |
| 10,000 | 48 ms | 65 ms | 50 ms | 14 KB |
| 50,000 | 268 ms | 300 ms | 275 ms | 14 KB |
| 100,000 | 542 ms | 614 ms | 549 ms | 14 KB |

Before pagination, the unfiltered list at 10,000 orders was a **5,036 KB** response; it is now **14 KB**, and the browser renders 25 rows.

### Where this design stops scaling, and what comes next

Response size no longer grows with the data, but server time does. The service reads every matching row and scores it in JavaScript, because the score depends on today's date and the formula lives in one place. That is fine into the tens of thousands of orders and reaches about half a second at 100,000. **Everything below is a recommendation and not implemented, except PostgreSQL (item 3)**, and the "Extending to microservices" section after it is likewise a design proposal, not code. In order of value:

1. **Store the priority score in a column**, recomputed on every write and by a nightly job (urgency changes daily). Then sort and page in SQL (`ORDER BY … LIMIT`, or keyset pagination for deep pages) with a composite index on `(status, priority_score)`.
2. **Compute KPIs with `GROUP BY` queries** instead of loading rows, and use an FTS5 (or PostgreSQL full-text) index for search.
3. **PostgreSQL is in place** (2026-12-05; see [Technical choices](#technical-choices)), so several API instances can share one database and writers no longer queue behind SQLite's single writer. With more instances, run the migrations as a release step instead of at startup (an advisory lock already makes simultaneous starts safe), and add connection pooling (PgBouncer, or Render's pooling on a paid plan).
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
- **Only open orders can be edited.** The detail panel edits an order with the same form used to create one; the order number can't change, and completed and cancelled orders are read-only.
- **Completing an order means its plan was met.** The **Complete** button records the full planned quantity, as the author chose; the API also accepts a smaller produced count with the completion, for a short run.
- **Produced units are entered by a planner** as a running total, not counted by machines. They can be recorded once an order has started, and never above its plan.
- **"Due soon" means due today or in the next 7 days**, and an open order **needs attention** when it is overdue, on hold or Critical.
- **Completed and cancelled are final**, and **deleting is permanent**: there is no soft delete, and the order's history is deleted with it.

## Known limitations and trade-offs

- **Deployment was tested once, by hand.** The sign-in, create, start, reload, delete and sign-out flow passed on the live Vercel and Render apps on 2026-12-04 (see [Live deployment](#live-deployment)), but there is no automated test against the deployed apps, and only Chromium was used.
- **Signing out doesn't revoke the token, and neither does changing the password.** Tokens are stateless, so a stolen token works until it expires (8 hours by default). Mitigations available today: a shorter `JWT_TTL_MINUTES`, or changing `JWT_SECRET` to end every session at once. A token version stored per user (checked on each request), or short-lived access tokens with refresh tokens, would close the gap.
- **The token is readable by page scripts** (`sessionStorage`). The app renders no untrusted HTML (no `v-html`; Vue escapes all text), which is the main defence. An `httpOnly` cookie would hide it from scripts but needs CSRF protection and cross-site cookie settings between Vercel and Render; a Content-Security-Policy header on the frontend host would add defence in depth.
- **Render's free database expires after 30 days and has no backups** (see [Database on Render](#database-on-render)), and the **proxy hop count is unverified** (see [Production notes](#production-notes)).
- **PostgreSQL is tested with PGlite**, PostgreSQL compiled to WebAssembly and run inside the test process, not with a PostgreSQL server. The first run on a real server is the Render deployment.
- **The history records who changed what and when, not why** (there is no comment field), and changes made directly in the database bypass it.
- **Only sign-in is rate limited.** The order endpoints need a valid token but have no request limit. The CSV export returns every matching order in one response, and, like the list, it reads every matching row first (see [Where this design stops scaling](#where-this-design-stops-scaling-and-what-comes-next)). Next steps would be a per-user request limit, plus a row cap or streaming for the export.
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
| Backend | 542: 349 on SQLite (17 files) and 193 on PostgreSQL (the 8 database test files again) | 95.8% / 94.6% |
| Frontend | 341 (26 files) | 98.4% / 91.2% |

Both suites were run on 2026-12-05 with `npm run test:coverage` (Node 24.14.0, `TZ=UTC`); every test passed. The frontend `vite build` also succeeds. Coverage is measured by the v8 provider over `src/`, excluding `backend/src/server.js` and `frontend/src/main.js`.

The backend runs as two Vitest projects (`backend/vitest.config.js`): `sqlite` runs every test file, and `postgres` runs the database test files again on PGlite, so both SQL dialects are held to the same behaviour. PGlite needs no database server, so neither does CI.

**Continuous integration:** [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs the same checks on GitHub Actions for every push to `main` and every pull request: `npm ci` and `npm test` for the backend, and `npm ci`, `npm test` and `npm run build` for the frontend, on Ubuntu with Node 24.14.0 (the version production runs). It needs no secrets.

**Strategy:** test each rule where it lives, then test the seams.

- **Unit tests** cover the pure parts:
  - the status lifecycle;
  - the priority score: every factor table, the bands, and that a bigger quantity or closer deadline never lowers the score;
  - pagination;
  - the score breakdown, production progress, the due-date filter and the attention reasons;
  - CSV writing, including the formula guard;
  - configuration checks;
  - form validation.
- **Database tests** cover both SQL clients, the migrations (an empty database, and an older database upgraded with every order and account kept and its progress and history filled in), the constraints, and the copy tool.
- **Service tests** run the business rules against in-memory SQLite and PGlite databases. They cover transitions, scoring and the timestamps recorded on start and completion, atomic combined updates, the produced-quantity rules, the history entries each change writes, the attention list and production totals, the export, and the startup account: created, unchanged on restart, re-hashed when the password changes.
- **HTTP integration tests** (Supertest, in-memory SQLite and PGlite, fixed clock) cover:
  - every endpoint, status code and error code, including order details, history and the CSV export with its filters;
  - sign-in: response shape, wrong password vs unknown user, rate limit;
  - every order endpoint rejecting a missing, expired, tampered, wrongly signed, `alg: none`, wrong-audience or deleted-user token;
  - validation edge cases.
- **Frontend tests** (jsdom) cover:
  - the HTTP client: the token header, and which 401s end the session (a late 401 for an earlier token does not);
  - both Pinia stores: session restore, expiry timer, sign-out, and ignoring replies that arrive after their session has ended;
  - each component: rendering, accessibility attributes and events, including the confirmation dialog (confirm, keep, Esc, a double click acting once, focus return), the summary cards (a click sets the status filter, a second click clears it) and the toolbar;
  - the order detail panel: details, progress, recording units, editing with the order form, history, and load and save errors; the insights; the due-date filters;
  - the date and history helpers (a `YYYY-MM-DD` date is never shifted by time zone);
  - app-level flow tests: signed-out view, sign-in, reload, sign-out, an expired session returning to sign-in, opening an order from the table and from the attention list, and downloading the filtered orders as CSV.
- **Manual checks** in a real browser against a production-mode build, as described in [Deployment rehearsal](#deployment-rehearsal). The 2026-12-05 features were also checked in a browser against the local API (`npm start`) at 320, 1,024 and 1,440 px, and the migration was run on a real local SQLite database, which kept every order.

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
| 9 | 2026-12-05 from 16:26 | Seven improvements: produced quantities and progress, editing in the dashboard, a per-order score breakdown, order details and history, dashboard insights with a due-date filter, CSV export, and PostgreSQL with migrations | "I have reviewed my existing Production Order Dashboard and compared the README against the new development requirements…" (pasted; the full text is in `docs/ai-usage-log.md`), then "continue and make no mistake" | Author chose "Render Postgres, free", "Ask me at each step" and "Fill to planned (Recommended)"; nothing was committed, pushed or deployed without asking | 542 backend tests (SQLite and PostgreSQL) and 341 frontend tests passed, including fixes from an independent code review and security review; `vite build`; the migration on a real local database; browser checks at 320 to 1,440 px. Not yet deployed |

### Notes on accuracy

- **Where the AI was wrong, or was overruled.** It proposed upgrading `zod` to 4.x (deferred), a one-line action row on narrow screens (reverted: it hid Cancel and Delete at 1,024 px) and, in the redesign plan, a screen-reader check and an axe audit that were then not run (so they are listed under [Known limitations](#known-limitations-and-trade-offs) and not claimed). During the redesign review, its own browser checks found that the table was cut off at 1,024 px and that an error message covered the pagination buttons; both were fixed and re-measured.
- **Rejected or deferred proposals.** Deploying from the AI session (needs accounts in the author's name), an `httpOnly` cookie for the token, and token revocation. Reasons are in `docs/ai-usage-log.md`.
- **Prompts hold no secrets.** The sign-in values in this repository are local examples only.

## Troubleshooting

- **`Invalid configuration:` on startup:** the message lists each problem. Usually `JWT_SECRET` is missing or shorter than 32 characters, or `AUTH_USERNAME` is set without `AUTH_PASSWORD`. Compare `backend/.env` with `.env.example`.
- **"Incorrect username or password." locally:** the password is whatever `AUTH_PASSWORD` was when the API last started. Restart the API after editing `.env`.
- **The deployed app can't reach the API**, or the browser console shows a CORS error: check that `VITE_API_BASE_URL` ends in `/api`, that the frontend was redeployed after setting it (it is built in), and that `CORS_ORIGIN` on Render is exactly the frontend's origin.
- **An error mentioning `node:sqlite`:** Node is older than 22.13. Check with `node -v` and upgrade.
- **The API stops at startup with a database error** while `DATABASE_URL` is set: the URL must start with `postgres://` or `postgresql://`, the server must be reachable, and a database reached over the internet usually needs `?sslmode=verify-full`. The startup log names the database in use: `Database: PostgreSQL (DATABASE_URL).` or `Database: SQLite file …`.
- **Port 3001 or 5173 already in use:** set `PORT` in `backend/.env` and update the proxy target in `frontend/vite.config.js`. If the frontend runs on another port, also update `CORS_ORIGIN`.
- **Start again with clean data:** stop the API, then run `npm run seed:reset` in `backend/` (on PostgreSQL too, when `DATABASE_URL` is set). This also deletes the orders' history.
