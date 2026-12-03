# AI Usage Log

This document records how AI assistance (Claude Code, an AI coding assistant) was used to design, build, review and verify the **Production Order Dashboard**. It covers what was asked, what the AI did, what the author decided, and how the results were checked.

**About the prompts in this log**

- Prompts are quoted **word for word** from the session transcripts, typos included. Long pasted material is shown in collapsible blocks.
- **The initial build has no recorded prompts.** The baseline (commit `ec5c5ca`, 2026-12-03 12:33) was written before any of the sessions below, and its prompts were not kept. Entries 1–5 describe that work from the code; no prompts have been reconstructed or invented for it.
- One session about Claude Code's own settings, unrelated to this project, is left out.
- Times are local (UTC+8), all on 2026-12-03.

---

## Session summary

- **Project**: `production-order-dashboard`
- **Architecture**: Layered Express + `node:sqlite` backend, Vue 3 + Pinia + Vite frontend
- **Key Focus**: Clean separation of domain logic (`statusTransitions.js`, `priorityScore.js`), parameterized SQL persistence, strict Zod input validation, and test coverage across unit, API integration, and UI component layers.

| Time | Prompt (short form) | Entry |
| --- | --- | --- |
| before 12:33 | Initial build — prompts not recorded | 1–5 |
| 13:10–13:48 | "why i cant run my backend and frontend server…", PowerShell error, duplicate folders, rename | 6 |
| 14:06 | `/ecc:plan` "Please conduct a thorough review of my existing Production Order Dashboard…" | 7 |
| 14:23 | "proceed with make no mistake 1. yes 2. build it on the server …" | 7 |
| 15:24 | "can u continue previous issues that u still solving" | 7 |
| 19:26 | Pasted the assignment brief; "2. yes write with details 3. dont commit yet …" | 8 |
| 20:57 | Answers: JWT login, "Prepare it, you deploy", and the instruction block for all three optional features | 8 |

---

## Part A — Initial build (prompts not recorded)

### 1. Repository Architecture & Database Selection
- **Goal**: Establish a clean full-stack folder layout that runs locally with minimal environment friction.
- **AI Contribution**: Proposed using Node.js 24's built-in `node:sqlite` (`DatabaseSync`) backed by `src/db/schema.sql`, eliminating external PostgreSQL setup while preserving raw SQL queries, constraints, and indexes.
- **Human/Engineering Review**:
  - Verified `node:sqlite` availability in Node `v24.14.0`.
  - Chose explicit SQLite dialect in `schema.sql` and parameterized `?` placeholders in `orders.repository.js` instead of an ORM to keep SQL transparent.
  - Added `createDatabase(':memory:')` support so API integration tests run isolated and deterministic.

### 2. Domain Modeling (`statusTransitions.js` & `priorityScore.js`)
- **Goal**: Isolate shop-floor state transitions and priority scheduling calculations from HTTP and database concerns.
- **AI Contribution**:
  - Designed the 5-state manufacturing lifecycle (`pending`, `in_progress`, `on_hold`, `completed`, `cancelled`) with explicit transition rules and primary toggle progression for `StatusToggleButton.vue`.
  - Designed a deterministic `calculatePriorityDetails(order, referenceDate)` function combining tier weight, UTC calendar-day due urgency, batch quantity logarithm, and execution state modifier.
- **Human/Engineering Review**:
  - Enforced UTC calendar-day normalization (`Date.UTC`) to avoid timezone-dependent off-by-one day bugs in `days_until_due` and `is_overdue`.
  - Assigned terminal orders (`completed`, `cancelled`) a priority score of `0` so finished work never outranks active shop-floor demand.
  - Added dependency injection for `nowFn` in `orders.service.js` to keep unit tests deterministic without mocking global `Date`.

### 3. Validation, Error Normalization & API Layer
- **Goal**: Guarantee consistent error responses and strict HTTP status codes.
- **AI Contribution**: Implemented Zod validation schemas (`order.schemas.js`), custom domain/HTTP error classes (`errorHandler.js`), and a `createApp()` factory (`app.js`) decoupled from `server.js`.
- **Human/Engineering Review**:
  - Mapped invalid status transitions to `409 Conflict` (`INVALID_STATUS_TRANSITION`) and schema failures to `400 Bad Request` (`VALIDATION_ERROR`).
  - Blocked spec edits (`PATCH /api/orders/:id`) on terminal orders (`completed` / `cancelled`) to preserve historical audit accuracy.

### 4. Frontend Store & Component Implementation
- **Goal**: Build a reactive dashboard using Vue 3 Composition API, Pinia, and clean component boundaries.
- **AI Contribution**: Created `ordersApi.js`, Pinia `orders.js` store, and modular components (`OrderForm.vue`, `OrderTable.vue`, `StatusBadge.vue`, `StatusToggleButton.vue`).
- **Human/Engineering Review**:
  - Ensured `ordersApi.js` safely handles `204 No Content` responses on `DELETE`.
  - Tracked per-row `updatingIds` in the Pinia store so concurrent status toggles disable only the affected row rather than locking the entire table.

### 5. Verification & Test Suite
- **Goal**: Verify correctness across domain rules, HTTP endpoints, and UI interactions.
- **Checks**: backend unit, service and HTTP integration tests (Supertest on in-memory SQLite); frontend component, store and API-client tests (jsdom); a production `vite build`. The suites have grown with every entry below; the final figures are in entry 8.

---

## Part B — Sessions with recorded prompts

### 6. Getting the app running locally (13:10–13:48)

**Prompts**

> why i cant run my backend and frontend server i already follow the readme.md file given

(sent with the README's setup lines selected in the editor), then the error it produced:

```text
PS C:\Users\US\SuduAi-local\Production-Order-Dashboard-1> cd backend
PS C:\Users\US\SuduAi-local\Production-Order-Dashboard-1\backend> npm run dev
npm : File C:\Program Files\nodejs\npm.ps1 cannot be loaded because running scripts is disabled on this system. For more information, see
about_Execution_Policies at https:/go.microsoft.com/fwlink/?LinkID=135170.
```

> inside C:\Users\US\SuduAi-local\Production-Order-Dashboard have 2 file like duplicate so which file should i remain and delete it

> help me to rename to production-order-dashboard and check it the fontend and backend already done install

In a second session, the same PowerShell error with "how should i start the server because i had faces the issues is", then "continue".

**What the AI did**

- Found that the README's `cd production-order-dashboard/backend` had led into an **older copy** of the project (Windows ignores letter case in folder names), so `npm install`, `.env` and seeding had all happened there. Set up the open copy and started both servers.
- Explained the PowerShell execution-policy error and gave two fixes: run `npm.cmd` instead of `npm`, or allow scripts once for the user account (`Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned`).
- Compared the two folders file by file (same commit, no uncommitted changes, identical sources) and recommended keeping `Production-Order-Dashboard-1`.
- Tried the rename; Windows refused because the folder was open in the editor. Nothing was changed or lost. Confirmed both installs were complete.

**Author's decision:** keep working in `Production-Order-Dashboard-1`.

### 7. Full review against the requirements (14:06–15:24)

**Prompt** (run through the `/ecc:plan` planning command):

<details>
<summary>"Please conduct a thorough review of my existing Production Order Dashboard implementation…" (full text)</summary>

```text
Please conduct a thorough review of my existing Production Order Dashboard implementation based on the full assignment requirements provided.

I want you to recheck the entire codebase and identify anything I have missed, any incomplete functionality, and anything that should be added or improved to meet the assignment requirements and achieve a high-quality, professional result.
please focus on:

1. Requirement Compliance: Check every requirement in the assignment against my actual implementation. Identify completed, partially completed, and missing features.
2.Code Quality: Review the overall code structure, modularity, naming conventions, reusability, maintainability, and coding standards.
3.Frontend: Check Vue.js components, state management, responsiveness, accessibility, form validation, and user experience.

4. Backend: Review API design, input validation, database integration, error handling, HTTP status codes, and security practices.

5.Testing: Verify existing tests, identify missing test cases, and improve test coverage where necessary.

6.Architecture & Scalability: Identify potential performance issues and improvements for handling thousands of production orders.

7.Documentation: Check whether the README, setup instructions, architecture overview, scalability considerations, assumptions, and AI Usage Log fully satisfy the requirements.

8.Best Practices: Identify potential bugs, duplicated code, unnecessary complexity, poor design decisions, and areas that could be implemented more professionally.

Expected deliverables:
A detailed requirement-by-requirement audit.

A list of missing features and weaknesses, ranked by priority.
Specific recommendations explaining what needs to be added, modified, or removed.

Implementation of necessary improvements directly in the existing codebase.
Additional tests to verify the improvements.

An updated README that accurately reflects the final implementation.

important instructions:

Do not assume that existing functionality works just because the code is present. Trace the actual implementation and verify it.

Do not unnecessarily rewrite working code or introduce unnecessary dependencies.

Preserve the existing architecture where it is appropriate.

Follow clean code principles and professional full-stack development practices.

Do not add features merely to make the project look impressive. Prioritise correctness, reliability, maintainability, and actual assignment compliance.

Do not claim that something is completed unless it has been implemented and verified.

My goal is to ensure the final submission fully satisfies the assignment requirements and demonstrates the code quality, technical judgement, and engineering standards expected of a professional Full Stack Developer at SuDu AI.
```

</details>

The AI answered with an audit and a phased plan, and asked five questions before changing any code: (1) paste the assignment brief; (2) build pagination on the server, or only document the limit; (3) add an edit-order form only if the brief requires one; (4) keep accepting past due dates; (5) commit per phase, or leave everything uncommitted.

**Reply:**

```text
proceed with make no mistake
1. yes
2. build it on the server
3. ok and make sure my UI/UX is user friendly
4.  Keep accepting them
5. leave everything uncommitted for you to review
```

The brief itself was pasted later (entry 8). The work then continued in a new session with:

> can u continue previous issues that u still solving

**What the AI did**

- Audited every tracked file and probed suspected bugs with throwaway scripts outside the repo before changing anything.
- Confirmed and fixed three defects, each with a regression test written first:
  - Search treated `%` and `_` as SQL wildcards, so searching `%` matched every order. Wildcards are now escaped.
  - Order numbers sorted as plain text, putting `PO-2026-1000` before `PO-2026-999`. A natural-order collator fixes it.
  - Duplicate order numbers were detected by matching SQLite's error message text. Detection now uses the error code, and order numbers are stored uppercase so the lookup uses the `UNIQUE` index instead of a `LOWER()` full scan.
- Added server-side pagination (`page`, `pageSize` ≤ 100), strict request bodies that reject unknown fields, one error detail per problem, and a bulk seeder (`--bulk=N`) for load testing.
- Reworked the frontend: per-field form errors with focus management, server errors mapped onto fields, pagination controls, debounced search, separate load and action errors, success messages in a live region, confirmation before cancel and delete, `aria-sort`, and colour-contrast fixes.
- Measured the list endpoint at 10k, 50k and 100k orders (figures in the README's Scalability section).

**Author's decisions:** pagination on the server; past due dates stay allowed; editing order details stays API-only; the UI must be user-friendly; nothing is committed until the author has reviewed it.

**Proposals rejected or reverted**

- **Upgrading `zod` to 4.x** for advisory GHSA-mrhx-c7xc-m3w5 was deferred: it is a major upgrade touching every schema. The one exposed array schema (the status filter) is de-duplicated and capped before validation instead, which cut a 1,000-value request's error body from 147 KB to 1.3 KB. The advisory is documented in the README.
- **Keeping a row's action buttons on one line** on narrow screens was tried and reverted: at 1,024 px it hid Cancel and Delete behind a horizontal scroll.

**Independent review:** a separate reviewer agent checked the full diff and found nothing critical or high. Its three findings were reproduced, then fixed with tests written first:

- A request body over 1 MB returned `500`; it now returns `413 PAYLOAD_TOO_LARGE`.
- `quantity: true` was stored as 1; only JSON numbers and digit strings are accepted now.
- Order ids like `1e3` or `0x10` were read as 1000 and 16; ids, `page` and `pageSize` accept plain digits only.

**Verification:** both test suites with coverage; `vite build`; every endpoint and error case exercised with curl against a 5,000-order database; and a Playwright-driven browser walkthrough (create, validation, duplicate number, search, multi-status filter, sort, paging, status change, cancel and delete confirmations, keyboard use of the status filter) with no console errors.

### 8. Brief compliance and the three optional features (19:26 onwards)

**Prompt:**

```text
1. <the full assignment brief, pasted: Task Description; 1. Frontend (Vue.js); 2. Backend (Node.js);
   3. Testing; 4. Scalability and Architecture; 5. Documentation; 6. Optional (Good to Have)>
 this is the assignment brief
2. yes write with details
3. dont commit yet after done all the part
make no mistake
```

"2. yes write with details" answered the AI's question about this log: write it in detail, with the real prompts.

The AI compared the brief with the code, line by line. It found:

- The brief's create form has three fields, but the API also required SKU and workstation, so a POST with only the brief's fields got `400`.
- The brief's status update is `PATCH /api/orders/:id`; status changes only worked on `/:id/status`.
- The table header said "Order #" rather than "Order ID".
- JWT authentication and deployment were not done. The priority score already existed.

It asked three questions. The answers, verbatim:

- *"Should I add JWT authentication?"* → **Add JWT login (Recommended)**
- *"Deploying makes the app public and needs accounts in your name. How should I handle it?"* → **Prepare it, you deploy (Recommended)**
- *"Our form and API also REQUIRE SKU and Workstation, so a POST with only the brief's three fields gets a 400. What should I do?"* → the instruction block below, rather than one of the listed options. The AI took the option it had recommended (make SKU and workstation optional), since the brief's form has only the three fields.

<details>
<summary>"implement this Please implement ALL THREE optional features…" (full text)</summary>

```text
implement this Please implement ALL THREE optional features from the assignment directly into my existing Production Order Dashboard codebase.

### 1. JWT Authentication
- Implement secure JWT-based authentication.
- Add login functionality and a frontend login interface.
- Protect all production order API endpoints so unauthenticated users cannot access them.
- Hash passwords securely using bcrypt or an equivalent library.
- Store JWT secrets and credentials in environment variables.
- Implement proper token validation, expiration, and authentication error handling.
- Do not hardcode passwords, tokens, or secret keys.

### 2. AI-Driven Production Order Priority Score
- Implement a priority scoring feature based on Production Order Quantity and Due Date.
- Higher quantities and closer or overdue deadlines should result in higher priority scores.
- Display the priority score clearly in the dashboard.
- Include appropriate priority classifications, such as High, Medium, and Low.
- Ensure the score updates automatically when relevant order information changes.
- Keep the scoring logic modular, reusable, and easy to extend.
- Since this is a simplified assignment feature, a transparent rule-based mock AI scoring algorithm is acceptable. Document its calculation and assumptions clearly. Do not misrepresent it as a trained machine learning model.

### 3. Deployment
- Prepare and deploy the Vue.js frontend and Node.js backend using suitable hosting platforms, such as Vercel and Render.
- Configure production environment variables, API URLs, CORS, authentication, and database connectivity correctly.
- Ensure the deployed application works end-to-end, including login, retrieving orders, creating orders, updating statuses, and displaying priority scores.
- Update the README with the actual live frontend and backend URLs.
- Do not claim deployment is successful unless the live application has been tested and verified. If access or credentials are unavailable, document the remaining deployment steps clearly.

### 4. Code Quality and Engineering Standards

Throughout the implementation, ensure that:
- The code is clean, modular, maintainable, and follows professional full-stack development best practices.
- Components, services, controllers, routes, and utilities are properly separated.
- Naming conventions are consistent.
- Business logic is separated from API and UI logic.
- Input validation, error handling, and security practices are properly implemented.
- Unnecessary dependencies, duplicated code, and unnecessary complexity are avoided.
- Existing functionality is preserved and does not break after the enhancements.

### 5. Testing and Final Verification

After implementation:
- Add unit and integration tests for authentication, protected endpoints, priority scoring, and relevant error scenarios.
- Run the existing and newly added test suites.
- Verify the frontend and backend integration.
- Check that unauthenticated requests are rejected and authenticated requests work correctly.
- Verify that the priority scoring produces consistent and sensible results.
- Fix any bugs or regressions discovered during testing.

### 6. Documentation

Update the README to include:
- Authentication setup and usage.
- Demo login instructions, without exposing production credentials.
- Priority scoring methodology and examples.
- Deployment architecture and live URLs.
- Required environment variables.
- Updated local setup instructions.
- Testing instructions.
- Any assumptions and limitations.

**Final objective:** I want all three optional features fully implemented, integrated, tested, and documented in my existing project. Do not simply provide code snippets or recommendations. Make the necessary changes directly in the codebase, verify that everything works, and ensure the final result meets professional Full Stack Developer engineering standards and the expectations of the SuDu AI assignment.

Before finishing, provide a final implementation report showing what was completed, which tests passed, any remaining limitations, and the verified deployment URLs.
```

</details>

**What the AI did**

- **Brief compliance:**
  - SKU and workstation are optional in the API and the form; orders without a workstation show "Unassigned".
  - `PATCH /api/orders/:id` accepts `{ "status": … }`, and status and field changes are checked together before one update.
  - The table header reads "Order ID".
- **JWT authentication:**
  - `POST /api/auth/login` checks the password against a bcrypt hash and returns an HS256 token. Verification pins the algorithm and checks issuer, audience, expiry, the required claims, and that the user still exists.
  - Every `/api/orders` route is behind `requireAuth`, with distinct `AUTH_REQUIRED`, `TOKEN_EXPIRED` and `INVALID_TOKEN` errors and RFC 6750 `WWW-Authenticate` headers.
  - Failed sign-ins are rate-limited per IP.
  - All settings are read and validated in `config/env.js`, which refuses the example `change-me` values in production. The sign-in account is created from environment variables at startup.
  - Frontend: a sign-in page, a session store with an expiry timer and restore on reload, one HTTP client that adds the token and ends the session on 401, and the order board reset whenever the session changes.
- **Priority score:**
  - The existing rule-based score now shows its level (Critical / High / Medium / Low) as a word beside the number, plus the order's tier.
  - A "How is the priority score calculated?" panel lists every rule, and says plainly that it is not a trained model.
  - The score is computed on every read, so it follows edits and the calendar automatically.
- **Deployment preparation:**
  - `render.yaml` (Render Blueprint for the API) and `frontend/.env.example` for `VITE_API_BASE_URL`.
  - Production CORS and proxy settings, plus step-by-step deployment instructions.
  - No hosting accounts were available, so the deployed setup was rehearsed locally with a production-mode API and a separately served build. The README says plainly that the app is **not deployed yet** and lists no URLs.
- **Usability:** checked the sign-in flow, keyboard focus and the layout at 375 px and 1,366 px in a real browser; fixed SKU tags wrapping, KPI cards on phones and over-tall rows on phones, while keeping the desktop table free of sideways scrolling.
- **Documentation:** rewrote the README to cover the topics the brief and the instruction block ask for, including the paragraph for non-technical readers. Its factual claims were checked against the code, for example contrast ratios computed, bundle size measured, and the worked score examples matched to the live API.

**Author's decisions:** add JWT login; the AI prepares the deployment and the author deploys; keep the brief's three-field create form working; no commits until everything is done.

**Proposals rejected or deferred**

- **Deploying from the AI session:** not done, because it needs accounts in the author's name and makes the app public.
- **`httpOnly` cookie instead of `sessionStorage` for the token:** deferred. It would need CSRF protection and cross-site cookie settings between two hosts. The trade-off is documented; the app renders no untrusted HTML.
- **Token revocation (denylist or refresh tokens):** documented as a limitation rather than built.

**Independent review:** a separate reviewer agent checked the authentication, priority, status-update and deployment changes. It found nothing critical or high, and confirmed that every number in the priority explainer matches the backend. Three findings were reproduced with failing tests first, then fixed:

- **(Medium)** An order action still in flight at sign-out could finish later, show its message in the next session and reload the list. Actions now ignore replies that arrive after their session has ended.
- **(Low)** A late 401 from a request made with an old token could sign out a user who had just signed in again. Only a 401 for the token currently in use now ends the session.
- **(Low)** The stand-in hash used to reject unknown usernames was created lazily, so the first such attempt took longer than a wrong password. It is now prepared when the service starts.

Two more were documented rather than changed:

- Tokens survive sign-out and password changes until they expire.
- The proxy hop count behind Render is unverified.

A third was accepted as is: sign-in passwords longer than bcrypt's 72-byte limit are truncated, which has no practical effect because the stored password is capped at 72 bytes.

**Verification (final)**

- Backend: **241 tests passing**, 97.7% statement / 94.7% branch coverage.
- Frontend: **180 tests passing**, 96.9% statement / 90.7% branch coverage; `vite build` succeeds with no Vue warnings.
- Rehearsed deployment in a real browser:
  - a wrong password is rejected and the right one signs in;
  - orders load cross-origin with the token;
  - a three-field order is created and starting it raises its score by 5;
  - the session survives a reload;
  - a tampered token returns the user to sign-in with the reason, and sign-out clears the session.
- From the command line: no token or a forged token gets `401`, and a preflight from another origin gets no CORS approval.
- `npm audit`: the only production advisory is the documented `zod` one; the authentication packages have none.

---

## How AI output was checked throughout

- **Nothing was taken on trust.** Suspected bugs were reproduced before being fixed, and every fix started with a test that failed for the right reason.
- **Documentation claims were checked against the running code**, not written from memory. Examples: API responses, error codes, contrast ratios, bundle size, and the score examples.
- **Independent reviews** by a separate reviewer agent after each round of work, with every finding reproduced before acting on it.
- **The author kept control of the repository.** All work was left uncommitted for review, as instructed, and deployment is left to the author.
