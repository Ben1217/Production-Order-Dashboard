# AI Usage Log

This document records how AI assistance (Claude Code) was used to design, build, review and verify the **Production Order Dashboard**, and what the author decided, reviewed and verified along the way. It is written for a technical reviewer: each significant task states the objective, what the AI contributed, what the author decided, why the final approach was chosen, what changed in the code and how it was checked.

**Contents:** [1 Overview](#1-project-overview) · [2 Tools and models](#2-ai-tools-and-models-used) · [3 Workflow](#3-development-workflow-and-ai-assistance) · [4 Architecture decisions](#4-architecture-and-technical-decisions) · [5 Implementation by task](#5-ai-assisted-implementation) · [6 Decisions and review](#6-developer-decisions-and-code-review) · [7 Verification evidence](#7-testing-and-verification-evidence) · [8 Reviews and bug fixes](#8-independent-review-and-bug-fixes) · [9 Deployment and CI](#9-deployment-and-cicd) · [10 Limitations](#10-limitations-and-outstanding-improvements) · [11 Prompts and outputs](#11-original-ai-prompts-and-relevant-outputs)

**Conventions used throughout**

- Times are local (UTC+8). Dates are 2026-12-03 to 2026-12-05.
- Tasks are numbered **W1–W13**. W1–W11 keep the numbers of the earlier version of this log (its old "12", a method note, is now folded into sections 3, 6 and 7). **W10a** and **W12** were added in the W12 revision. **W13** (2026-12-05) was added afterwards; earlier entries were left as written, except status lines marked "updated in W13".
- Evidence is labelled **Local** (run on the author's machine or a clean local clone), **Live** (observed against the deployed Vercel and Render services) or **Not done**.
- Prompts are quoted **word for word**, typos included, and were not edited. Long ones are collapsed in section 11.
- This log holds the author's prompts, summaries of what the AI did, and the evidence. It does not hold full AI transcripts. The raw session records are on the author's machine (`~/.claude/projects/…`), not in this repository.
- Nothing here is reconstructed. Where a record does not exist, the entry says so.

---

## 1. Project Overview

**What it is.** A full-stack dashboard for production (manufacturing) orders: create, list, search, filter, sort, paginate and update the status of orders, with a rule-based priority score and JWT sign-in. Since W13 it also records produced quantities, explains each order's score, keeps each order's history, shows dashboard insights, exports CSV and is set up to keep its data in PostgreSQL on Render. It was built as a take-home assignment for SuDu AI. The assignment brief is not stored in the repository; its text was pasted into the W7 prompt.

**Stack (checked against `package.json` on 2026-12-05).**

| Layer | Technology |
| --- | --- |
| Backend | Node.js 24.14.0, Express 4, PostgreSQL through `pg` 8 (production) or built-in `node:sqlite` (local), Zod 3 (validation), `bcryptjs` (password hashing), `jose` (JWT), `express-rate-limit`, `cors` |
| Frontend | Vue 3.5 (Composition API), Pinia 3, Vite 6 |
| Tests | Vitest 3 (both packages), Supertest (HTTP integration, in-memory SQLite and PGlite), PGlite 0.6 (PostgreSQL in-process, since W13), jsdom (components) |
| Hosting | Render (API, `render.yaml`), Vercel (frontend) |
| CI | GitHub Actions, `.github/workflows/ci.yml` (pushed in `e64aa2e`; its runs were not checked from this machine, see section 9; updated in W13) |

**Architecture in one paragraph.** The backend is layered: routes → controllers → services → repositories, with pure domain modules (`statusTransitions.js`, `priorityScore.js`, `pagination.js`) that know nothing about HTTP or SQL. `createApp()` builds the Express app separately from `server.js`, so tests can run it against `:memory:` SQLite (and, since W13, PGlite). Since W13 the repositories use a small `SqlClient` interface with a SQLite and a PostgreSQL implementation. The frontend keeps server state in Pinia stores behind one HTTP client; components are presentational.

**Repository history and where AI fits**

| Commit | Date | Subject | Related tasks |
| --- | --- | --- | --- |
| `ec5c5ca` | 12-03 12:33 | chore: add production order dashboard baseline | W1–W5 (prompts not recorded) |
| `a109287` | 12-03 12:33 | feat: make the order status filter multi-select | Same minute as the baseline; before any recorded session |
| `30a75fc` | 12-04 02:55 | feat!: add JWT sign-in, pagination and Render deployment | W6, W7, W8 |
| `4e3c68d` | 12-04 16:24 | feat: redesign dashboard UI with KPI summary, toolbar and confirm dialog | W9 |
| `80d7f2c` | 12-04 16:30 | chore: ignore Playwright MCP output folder | W9 (the only commit run by the AI, at the author's request) |
| `4d72ffe` | 12-04 18:10 | docs: record live deployment test and sync README with current state | W10 |
| `e64aa2e` | 12-04 22:39 | ci: add test workflow and update AI usage log | W11, W12 (row updated in W13) |
| the commit after `e64aa2e` | 12-05 or later | The seven improvements, `render.yaml`, the README and the W13 entries in this log, committed and pushed by the author (D24) | W13 |

The author made the commits `30a75fc`, `4e3c68d` and `4d72ffe`: no AI commit command for them appears in the session records. All AI work in W6 and W7 was left uncommitted until the author had reviewed it.

---

## 2. AI Tools and Models Used

**Tool.** Claude Code (Anthropic's command-line coding assistant, used from VS Code). No other AI tool (ChatGPT, Copilot or similar) appears in the session records on this machine. The records cannot show what the author may have used elsewhere.

**Models, from the session records.** Each assistant record names its model, and the author's `/model` commands are recorded with their timestamps.

| Task | Time (local) | Model | Session records (first 8 characters) |
| --- | --- | --- | --- |
| W1–W5 | before 12-03 12:33 | Not recorded | none |
| W6 | 12-03 from 14:06 | Claude Opus 5.5 | `b3ca8231`, `c6869e44` |
| W7 | 12-03 19:26 onward | Claude Opus 5.5 | `c6869e44` |
| W8 | 12-04 02:37–02:54 | Claude Opus 5.5 | `c43f4572` |
| W9 | 12-04 12:17–16:50 | Claude Opus 5.5 | `557b3843`, `16957640` |
| W10 | 12-04 16:50–17:41 | **Claude Sonnet 5.5** | `16957640` (172 assistant records) |
| W10a | 12-04 18:33–20:28 | Claude Opus 5.5 | `16957640` |
| W11 | 12-04 20:36–21:51 | **Claude Opus 5.5** | `14c094b4` (every assistant record Opus 5.5) |
| W12 | 12-04 22:09 | Claude Sonnet 5.5 | `c063d1ef` |
| W13 | 12-05 16:26–17:37, then from 17:48 | Claude Opus 5.5 | `4af6ee9a` (684 assistant records), `70cbc52e` (456); every one Opus 5.5 |

**Correction made in this revision.** The earlier version of this log said Opus 5.5 did entries 6–10 and 12 and Sonnet 5.5 did entry 11. The records show otherwise:

- **W11 ran on Opus 5.5.** Its first recorded step is a `/model` command that set Opus 5.5 (20:36), before the first prompt, and no Sonnet record exists in that session. The earlier "Sonnet 5.5 did entry 11" was an error. W11's own text ("The author first chose Claude Opus 5.5") was correct.
- **W10 ran on Sonnet 5.5.** The author switched to Sonnet 5.5 at 16:50:16, ten seconds before the documentation prompt, and back to Opus 5.5 at 18:33. This agrees with the README's AI Usage Log, which already names Sonnet 5.5 for the documentation review.

**Claude Haiku 5.5** appears in short automatic helper calls that write session summaries, and in a side conversation where the author selected it with `/model haiku`. No project change in this log is attributed to Haiku.

**Not logged.** (1) A session about Claude Code's own settings, unrelated to this project. (2) Short side conversations on 12-04 about how to make a git commit, a commit message, `backend/.env` and `ci.yml` (Sonnet 5.5, then Haiku 5.5). No commit in the history is attributable to them.

---

## 3. Development Workflow and AI Assistance

The sessions follow the same loop. The author sets the requirement and the constraints; the AI audits and proposes; the author decides; the AI implements; the work is verified, reviewed and only then committed by the author.

1. **Author specifies the goal and the rules.** Prompts repeat the same constraints: do not assume code works, do not rewrite working code, add no needless dependencies, do not claim "done" without verification, and "make no mistake". Examples are quoted in section 6.
2. **AI audits before changing anything.** In W6 it traced the code and reproduced suspected bugs with throwaway scripts outside the repository. In W9 the author asked for analysis and a plan with no code changes first, and the AI ran the app in a browser and measured the layout before proposing anything.
3. **AI asks, author answers.** At each branch the AI stopped with a short list of options. The author's answers are recorded word for word (W6, W7, W9).
4. **Tests first.** Each confirmed defect got a failing regression test before the fix (W6, W7).
5. **Independent review.** A separate reviewer sub-agent (itself an AI, not a human) read the diff after W6, W7, W9 and W13 (in W13 a code reviewer and a security reviewer). Each finding was reproduced before acting on it.
6. **Verify in the real thing.** Test suites with coverage, a production build, curl against a large database, and browser walkthroughs; for deployment, the live app (section 7).
7. **Author owns the repository.** W6 and W7 were left uncommitted for review, as instructed. The author ran the feature commits and did the deployment on Render and Vercel. The AI looked at the Render account read-only through a connector in W10 and did not deploy.

**What the author supplied that the AI could not:** the assignment brief, every scope decision in section 6, hosting accounts, the production sign-in details (never copied into the repository), and commit authority.

---

## 4. Architecture and Technical Decisions

| Area | Decision | Reasoning | Origin | Evidence |
| --- | --- | --- | --- | --- |
| Persistence | `node:sqlite` with raw, parameterised SQL (`?`), no ORM | Keeps SQL visible and reviewable; no database server to install; `:memory:` databases make API tests isolated and deterministic | AI proposal; author chose the SQL dialect and no ORM | `backend/src/db/schema.sql` (until W13; now migration 1 in `db/migrations.js`), `repositories/orders.repository.js`, `config/database.js` |
| Layering | routes → controllers → services → repositories; pure domain modules | Domain rules testable without HTTP or SQL; `nowFn` injected into the service so tests need no global `Date` mocking | AI design; author review | `backend/src/` |
| Status rules | Five states with explicit transitions; terminal states (`completed`, `cancelled`) lock the spec | A finished order cannot reappear as waiting; audit accuracy | AI design; author review | `domain/statusTransitions.js` |
| Priority score | Deterministic rule-based score: tier weight, UTC calendar-day urgency, `log` of quantity, execution-state modifier; terminal orders score 0. Explained in the UI as not a trained model | Transparent and testable; `Date.UTC` day normalisation avoids timezone off-by-one errors; computed on every read so it follows edits and the calendar | AI design; author review; author's W7 instruction to document it as rule-based | `domain/priorityScore.js`, README "Priority score" |
| Validation | Zod schemas, strict bodies (unknown fields rejected), one error detail per problem | Fail fast at the boundary with predictable `400` bodies | AI | `validation/order.schemas.js`, `validation/auth.schemas.js` |
| Error contract | `400 VALIDATION_ERROR`, `409 INVALID_STATUS_TRANSITION`, `401 AUTH_REQUIRED / TOKEN_EXPIRED / INVALID_TOKEN`, `413 PAYLOAD_TOO_LARGE` | Distinct machine-readable codes the UI can map onto fields and messages | AI; the `413` came from a review finding | `middleware/errorHandler.js` |
| Listing at scale | Server-side pagination (`page`, `pageSize` ≤ 100), search and multi-status filter in SQL; the priority score is computed per request and the list is sorted in memory before the page is cut | The score depends on today's date, so it cannot sit in an index. This costs more as the table grows; measured at 10k, 50k and 100k orders (README "Scalability") | Author chose server-side pagination (D1); AI built and measured it | `domain/pagination.js`, `services/orders.service.js` |
| Uniqueness | Order numbers stored uppercase; duplicates detected by SQLite error **code** | Uses the `UNIQUE` index instead of a `LOWER()` full scan; no dependence on error message text | AI (from audit finding) | `repositories/orders.repository.js` |
| Authentication | `bcryptjs` hash; HS256 JWT via `jose` with algorithm pinned and issuer, audience, expiry and required claims checked; per-IP rate limit on sign-in; secrets validated at startup, `change-me` values refused in production | Standard, auditable controls with minimal dependencies | AI; author asked for JWT (D7) | `services/auth.service.js`, `middleware/requireAuth.js`, `config/env.js` |
| Token storage | `sessionStorage`, with expiry timer and sign-out on a 401 for the current token | An `httpOnly` cookie would need CSRF protection and cross-site cookie settings between two hosts; the app renders no untrusted HTML. Trade-off documented | Deferred (D11) | README, `frontend/src/stores/auth.js` |
| Frontend state | Pinia stores, one HTTP client that adds the token and ends the session on 401; per-row `updatingIds` so one status change does not lock the table | Clear single owner for server state; narrow loading states | AI; author review | `frontend/src/stores/orders.js`, `frontend/src/api/httpClient.js` |
| UI system | Shared design tokens in `frontend/src/styles/`; KPI cards that filter by status; toolbar; accessible confirm dialog instead of `confirm()`; card layout for narrow screens | Consistency and clarity for non-technical stakeholders; contrast and touch targets measured | AI proposal; author chose Option A and the extras (D13, D14) | `KpiSummary.vue`, `OrderToolbar.vue`, `ConfirmDialog.vue` |
| Persistence (W13) | PostgreSQL through `pg` when `DATABASE_URL` is set, SQLite otherwise, behind one `SqlClient` interface; versioned migrations in `schema_migrations` replace `schema.sql`; Render's free PostgreSQL in `render.yaml` | Render's free web service loses a SQLite file on every restart, while a managed database keeps the data; SQLite keeps local setup free of servers; migrations upgrade existing databases in place | AI evaluation and proposal; author chose the free plan (D21) | `backend/src/db/`, `config/database.js`, `render.yaml` |
| Production quantity (W13) | `completed_quantity` stored; remaining units and percentage computed on read; units only after the start, never above plan; Complete fills to plan | Derived values can't drift from stored ones; the rules follow the status lifecycle | AI proposal; author chose "Fill to planned" (D23) | `domain/production.js`, `services/orders.service.js` |
| History (W13) | `order_activity` rows written in the same transaction as each change, with the signed-in username | A change and its record can't disagree; no extra infrastructure | AI | `repositories/activity.repository.js` |
| Score explanation (W13) | The breakdown uses the same factor function as the score; formula and tiers unchanged | The explanation can't disagree with the score | AI; the author's instruction to preserve the formula | `domain/priorityScore.js` |

**Deferred or rejected.** Upgrading Zod to 4.x for advisory GHSA-mrhx-c7xc-m3w5 (a major upgrade touching every schema): the exposed array schema is de-duplicated and capped instead, and the advisory is documented. Token revocation (denylist or refresh tokens): documented as a limitation. See D5, D11 and D12.

---

## 5. AI-Assisted Implementation

Each task follows the same fields. "Decisions" point to the register in section 6.

### Initial build (W1–W5): prompts not recorded

The baseline was committed as `ec5c5ca` at 2026-12-03 12:33, before any recorded session. No prompts, replies or model names were kept for it, and none have been invented. W1–W5 describe the work from the code and from the earlier version of this log; the "decisions" below are the author's statements as recorded there and cannot be checked against a session record.

| Task | Objective | AI contribution | Developer decisions (as recorded) | Implementation and verification |
| --- | --- | --- | --- | --- |
| **W1** Repository and database | A clean full-stack layout that runs locally with little setup | Proposed `node:sqlite` (`DatabaseSync`) with `schema.sql` instead of an external database | Chose the explicit SQLite dialect and `?` placeholders over an ORM; added `createDatabase(':memory:')` for isolated tests | `backend/src/db/schema.sql`, `config/database.js`, `repositories/orders.repository.js`. Availability of `node:sqlite` checked on Node v24.14.0 |
| **W2** Domain modelling | Keep shop-floor rules and scheduling maths apart from HTTP and SQL | Designed the five-state lifecycle, the transition rules and `calculatePriorityDetails(order, referenceDate)` | Required UTC calendar-day normalisation (`Date.UTC`); terminal orders score 0; `nowFn` injection for deterministic tests | `domain/statusTransitions.js`, `domain/priorityScore.js`, `services/orders.service.js` |
| **W3** Validation and API | Consistent errors and strict status codes | Zod schemas, error classes, `createApp()` factory | Mapped invalid transitions to `409`, schema failures to `400`; blocked edits to terminal orders | `validation/order.schemas.js`, `middleware/errorHandler.js`, `app.js` |
| **W4** Frontend | Reactive dashboard with clean component boundaries | `ordersApi.js`, Pinia store, `OrderForm`, `OrderTable`, `StatusBadge`, `StatusToggleButton` | Safe handling of `204 No Content` on delete; per-row `updatingIds` | `frontend/src/api`, `stores`, `components` |
| **W5** Tests | Cover domain rules, endpoints and UI behaviour | Backend unit, service and Supertest integration tests; frontend component, store and API-client tests | None recorded | Suites grew with every later task; current figures are in section 7 |

### W6. Full review against the requirements (12-03, from 14:06) · Opus 5.5

- **Objective.** Check the implementation against the requirements, find what was missing or wrong, and fix it with tests, without rewriting working code.
- **AI contribution.** Audited every tracked file and reproduced suspected bugs with throwaway scripts outside the repository. Confirmed three defects, built server-side pagination, reworked the frontend form and list, wrote a bulk seeder, measured the list endpoint at scale, and answered the audit with a phased plan and five questions (section 11).
- **Developer decisions.** D1–D5: build pagination on the server; keep accepting past due dates; editing order details stays API-only while the UI must be user-friendly; leave everything uncommitted for review; defer the Zod 4 upgrade.
- **Technical reasoning.**
  - Search treated `%` and `_` as SQL wildcards, so searching `%` matched every order. Wildcards are now escaped.
  - Order numbers sorted as text (`PO-2026-1000` before `PO-2026-999`). A natural-order collator fixes it.
  - Duplicates were detected by matching SQLite's message text. Detection now uses the error code, and storing order numbers uppercase lets the lookup use the `UNIQUE` index rather than a `LOWER()` scan.
  - Bodies reject unknown fields. The status filter is de-duplicated and capped before validation, which cut a 1,000-value request's error body from 147 KB to 1.3 KB.
- **Implementation.** `repositories/orders.repository.js`, `domain/pagination.js`, `validation/order.schemas.js`, `services/orders.service.js`, `db/seed.js` (`--bulk=N`); on the frontend: per-field form errors with focus management, server errors mapped onto fields, pagination controls, debounced search, separate load and action errors, success messages in a live region, confirmation before cancel and delete, `aria-sort`, colour-contrast fixes. A change that kept row actions on one line was reverted: at 1,024 px it hid Cancel and Delete behind a horizontal scroll.
- **Verification.** Each fix had a regression test written first and seen to fail. Both suites with coverage, `vite build`, every endpoint and error case with curl against a 5,000-order database, and a Playwright-driven walkthrough (create, validation, duplicate number, search, multi-status filter, sort, paging, status change, confirmations, keyboard use of the filter) with no console errors. Reviewer findings are in section 8.
- **Evidence.** Committed in `30a75fc`. Scalability measurements are in the README's Scalability section.

### W7. Brief compliance and the three optional features (12-03, 19:26 onward) · Opus 5.5

- **Objective.** Compare the pasted brief with the code and implement JWT authentication, the priority score display and deployment preparation, without breaking existing behaviour.
- **AI contribution.** Found gaps by comparing the brief line by line: the create form had three fields but the API also required SKU and workstation; the status update was only on `/:id/status` instead of `PATCH /api/orders/:id`; the table header said "Order #" rather than "Order ID"; JWT and deployment were not done. Then implemented the changes below.
- **Developer decisions.** D7–D12: add JWT login; "prepare it, you deploy"; the three-field create form must work, so SKU and workstation became optional; no commits until all parts are done.
- **Technical reasoning.** See sections 4 and 8. Tokens carry only the user id; verification pins HS256 and checks issuer, audience, expiry and required claims, and that the user still exists; unknown usernames are compared against a stand-in hash prepared at startup so response time does not reveal which usernames exist. `config/env.js` is the single place where settings are read and validated, and it refuses the example `change-me` values in production.
- **Implementation.**
  - *API:* `POST /api/auth/login`; `requireAuth` on every `/api/orders` route with `AUTH_REQUIRED`, `TOKEN_EXPIRED`, `INVALID_TOKEN` and RFC 6750 `WWW-Authenticate` headers; per-IP sign-in rate limit; account created from environment variables at startup; `PATCH /api/orders/:id` accepts `{ "status": … }` with status and field changes checked together before one update.
  - *Frontend:* sign-in page; session store with expiry timer and restore on reload; one HTTP client that adds the token and ends the session on a 401; board reset on session change; priority level (Critical / High / Medium / Low) shown beside the number, with a "How is the priority score calculated?" panel that states plainly that it is not a trained model.
  - *Deployment preparation:* `render.yaml`, `frontend/.env.example` (`VITE_API_BASE_URL`), production CORS and proxy settings, step-by-step README instructions.
  - *Usability:* sign-in flow, focus and layout checked at 375 px and 1,366 px; fixed SKU tag wrapping, KPI cards on phones and over-tall phone rows.
- **Verification.** At the end of W7: backend **241 tests**, frontend **180 tests**, `vite build` clean. Deployment rehearsed locally in a real browser with a production-mode API and a separately served build: wrong password rejected and right one accepted; orders load cross-origin with the token; a three-field order is created and starting it raises its score by 5; session survives reload; a tampered token returns to sign-in with a reason; sign-out clears the session. From the command line, no token or a forged token gets `401`, and a preflight from another origin gets no CORS approval. `npm audit`: the only production advisory is the documented Zod one.
- **Evidence.** Committed in `30a75fc`. At the end of W7 the README said plainly that the app was **not deployed**; no URL was listed until W10 verified one.

### W8. Commit message and git commands (12-04, 02:37–02:54) · Opus 5.5

- **Objective.** Commit the W6 and W7 changes with an accurate message.
- **AI contribution.** Read the whole change set (34 modified and about 35 new files), ran both suites so the message could state real counts (backend 241, frontend 180), drafted a conventional-commit message, shortened it from 196 lines to 38 when asked, and listed `git add -A` and `git commit -F <file>`.
- **Developer decisions.** The author ran the commit, recorded as `30a75fc`, whose subject matches the draft.
- **Verification and evidence.** Counts were from fresh runs. The session's opening request is not in the saved transcript text, so it is not shown.

### W9. UI/UX redesign (12-04, 12:36–16:30) · Opus 5.5

- **Objective.** A consistent, understandable interface for non-technical stakeholders with all existing behaviour preserved. The author asked for analysis and a plan first, with no code changes.
- **AI contribution.** Measured the running app at 1,440, 820 and 390 px (13 font sizes, 34 of 41 buttons under 32 px tall, a 1,189 px table in a 325 px space on a phone), delivered the eight-section plan, then implemented the redesign after the author's answers (D13–D15). Added design tokens and base styles (`src/styles/`), `KpiSummary` (cards that filter by status), `OrderToolbar`, `ConfirmDialog` replacing the browser's `confirm()`, a "last updated" time, a sticky table header, a date formatter and a card layout for narrow screens. Store calls, API calls, validation and business rules were left unchanged.
- **Developer decisions.** D13–D17: Option A (every row action visible); add the summary cards, last-updated time and sticky header; wording changes allowed; the author committed the frontend (`4e3c68d`) and asked the AI to add `.playwright-mcp/` to `.gitignore` and commit it (`80d7f2c`).
- **Technical reasoning.** Contrast, touch-target size and overflow were treated as measurable, so each was measured before and after rather than judged by eye.
- **Verification.** 221 frontend tests (up from 180) and `vite build`. Browser checks from 320 to 1,440 px with no sideways overflow, including every field at its maximum length; a script measured text contrast on 10 page states (about 1,650 element checks) with nothing under 4.5:1. Success and error messages were triggered by faking the server's reply in the browser, so no stored order was changed. Defects found this way are in section 8.
- **Evidence.** `4e3c68d`, `80d7f2c`.

### W10. Documentation review and README update (12-04, 16:50–17:41) · Sonnet 5.5

- **Objective.** Make the README accurate and complete against the requirement list, add an AI Usage Log section, and verify the live deployment, without touching application code.
- **AI contribution.** Compared the README with the code: routes, environment variables and defaults, schema and indexes, scoring tables (all five worked examples recomputed), error codes, validation limits, scripts, dependencies, `render.yaml` and the frontend file list. The backend sections were accurate. Corrected what was stale: the README predated the redesign (components, `confirm()`, phone layout, 180 tests, bundle size), had no AI Usage Log, and still said "not deployed". Added a system diagram, labelled implemented versus recommended scalability work, and added entries to this log for sessions it had not recorded (the redesign and this review).
- **Developer decisions.** The author pasted the Vercel production URL and the production sign-in details. The password is deliberately not recorded in the repository or here.
- **Technical reasoning.** A read-only look at the author's Render account found a running `production-order-api` service. Public probes confirmed health, auth and CORS behaviour, so the README records only what was observed. No Vercel project could be confirmed through the connector, so the frontend URL came from the author.
- **Implementation.** `README.md` and `docs/ai-usage-log.md` only.
- **Verification.**
  - *Local:* both suites with coverage re-run (backend 241, frontend 221); `npm audit` re-run (same advisories); a script checked that every README anchor and relative link resolves.
  - *Live:* on the Vercel deployment, a wrong password was rejected and the right one signed in and loaded 9 orders from the Render API; an order was created from the three brief fields, started (score 43, matching the formula), kept through a reload, then deleted; the session was signed out. A first delete attempt failed because the script looked for the wrong dialog role (`alertdialog`); the AI confirmed the test order still existed, finished the clean-up and checked the board was back to 9 orders.
- **Evidence.** `4d72ffe`; the README's "Live deployment" section.

### W10a. Hiring-reviewer code review (12-04, 18:33–20:28) · Opus 5.5 · added in this revision

This session was not in the earlier log. It is recorded here from the session record so the history is complete, and because W11 starts from its outcome.

- **Objective.** A review of the repository against seven hiring criteria (code quality, functionality, scalability, testing, documentation, leadership and ownership, bonus features), with file and line references and fixes ranked by impact. The prompt is in section 11.
- **AI contribution.** Produced the review. Its findings are **not summarised in this log** because they were not re-read for this revision. W11 records the gaps it left open: no CI, no linting, no committed browser tests, sorting and summary computed in memory, no audit trail.
- **Developer decisions.** At 20:26 the author replied to a numbered list of five proposals with: "1.add the cold start "waking up the server" message / 2.yes add on / 3. yes / 4. yess add on / 5. yes". The questions those numbers answer are not in the saved text. See section 10: no such notice exists in the code.
- **Verification and evidence.** None recorded for this session.

### W11. Resuming the session: sorting check and CI (12-04, 20:36–21:51) · Opus 5.5

- **Objective.** Finish what W10a left open, starting with whether in-memory sorting was a correctness bug.
- **AI contribution.** Loaded the saved summary of the previous session and proposed: check sorting first, then add CI (no new dependency), leaving linting and an audit trail optional. The author approved with "yes and make no mistake".
- **Developer decisions.** D19, D20.
- **Technical reasoning.** **Sorting is not a bug.** `listOrders` (`backend/src/services/orders.service.js`) scores and sorts every matching order before it cuts out the requested page, and the frontend shows rows in API order. The existing test "returns consecutive, non-overlapping pages that cover every order once" proves the order holds across pages. In-memory sorting is a scaling trade-off (section 4) already described in the README. The CI action versions and inputs were read from each action's `action.yml`.
- **Implementation.** Added `.github/workflows/ci.yml`: on every push to `main` and every pull request it runs `npm ci` and `npm test` for the backend, and `npm ci`, `npm test` and `npm run build` for the frontend, on Ubuntu with Node 24.14.0 (production's version), `permissions: contents: read`, no secrets, `persist-credentials: false`. Updated the README (Project layout, Testing, AI Usage Log table).
- **Verification (Local).** On a fresh clone of `4d72ffe` with no `.env` and no `node_modules`: backend 241 passed, frontend 221 passed, `vite build` succeeded; both suites again with `TZ=UTC` (the runner's zone) with the same results. A script checked that all 127 relative imports match their files' letter case, because Linux is case-sensitive and Windows is not; a deliberately miscased import was caught, which shows the check works. The workflow file was parsed and its structure checked. **Not verified:** `actionlint` (download not permitted), the suites on Linux (Docker was not running), and any run on GitHub.
- **Evidence.** The workflow file is uncommitted at the time of this revision. The AI committed and pushed nothing.

### W12. Restructuring this log (12-04, 22:09) · Sonnet 5.5 · this revision

- **Objective.** Turn the earlier chronological log into a navigable engineering document that shows ownership and evidence without hiding AI involvement. The prompt is in section 11.
- **AI contribution.** Reorganised the document into the 11 required sections; checked its claims against the code, `package.json`, configs, git history and the session records; and corrected the errors listed below.
- **Developer decisions.** Instructed that prompts stay unedited, nothing be invented, application code stay untouched, and the model-attribution inconsistency be resolved from records.
- **Verification.** Both suites and the frontend build re-run (section 7); file paths cited here checked to exist; models and `/model` switches read from the session records; every verbatim prompt block checked for byte-for-byte survival by a script.
- **Corrections to the earlier version:**
  - The model for entry 11 (see section 2) and the line that Opus 5.5 did entry 10.
  - The session-summary table cited entry numbers that did not match the entries (for example "14:06 → 7" for entry 6), and two cross-references were off by one ("pasted later (entry 8)" meant entry 7).
  - "Entries 6–8 are on 12-03" was wrong for entry 8 (12-04, 02:37), and "9–12" counted a method note as an entry.
  - W10's start time was given as "about 16:30"; the record shows the prompt at 16:50 (16:30 was a context continuation).
  - W10a was missing.

### W13. Seven improvements, from production tracking to PostgreSQL (12-05, 16:26–17:37 and from 17:48) · Opus 5.5

- **Objective.** Implement seven specific missing features without rebuilding the application or duplicating features; keep the scoring formula and its four tiers, authentication, server-side pagination, filtering, validation and the existing tests; verify before claiming anything is finished. The prompt is in section 11.
- **AI contribution.** Inspected the repository against the seven items before changing anything (for example, `PATCH /api/orders/:id` could already edit an order's details but the dashboard had no form for it, and there was no produced quantity, history, export or lasting database on Render), asked three questions (D21–D23), then implemented the items with tests. The first session ran out of context at 17:37; the second resumed from its summary with "continue and make no mistake".
- **Developer decisions.** D21–D23.
- **Implementation.**
  1. *Production quantity.* Migration 2 adds `completed_quantity` (0 up to the planned quantity; completed orders are filled to plan). `remaining_quantity` and `progress_percent` are computed on read. Units can be recorded only after the order has started (`409 ORDER_NOT_STARTED`) and never above plan, and the plan can't drop below the units made. Progress bars and a record form are in the detail panel.
  2. *Editing.* The existing `OrderForm` is reused in the detail panel and sends only the changed fields to the existing `PATCH /api/orders/:id`.
  3. *Score explanation.* `explainPriorityScore` uses the same factor function as the score, and `GET /api/orders/:id` returns it as `priority_breakdown`. The formula and tiers did not change: scored with the committed and the current code, 5,000 generated orders got identical scores at two dates.
  4. *Details and history.* Migration 3 adds `order_activity`. Every create, edit, production update and status change writes entries in the same transaction, with the signed-in username. `GET /api/orders/:id/activity`; `OrderDetailPanel` (a native `<dialog>`) with `ActivityTimeline`.
  5. *Dashboard.* `dueSoonCount`, an attention list and production totals in the list's `summary`; a `due` filter (`overdue`, `due_soon`) on the API, the summary cards and the toolbar; `DashboardInsights` with a status chart and planned-versus-produced bars per workstation.
  6. *CSV export.* `GET /api/orders/export.csv` with the list's filters and sort, every page, a byte-order mark and a formula-injection guard; an Export CSV button.
  7. *Persistence.* A `SqlClient` interface with SQLite and PostgreSQL (`pg`) implementations; versioned migrations recorded in `schema_migrations` replace `schema.sql`; a row lock and advisory locks on PostgreSQL; a copy tool from SQLite to PostgreSQL; `render.yaml` adds a free Render PostgreSQL database and `DATABASE_URL`. The database tests run on SQLite and on PGlite.
- **Review.** A code-review and a security-review sub-agent read the finished changes. Their findings and the fixes, each made test first, are in section 8, rows 23–27.
- **Verification.** Section 7. **Not done yet:** the deployment and the live restart test, which wait for the author's approval (D22), and any run against a PostgreSQL server (only PGlite, in-process).
- **Evidence.** Uncommitted at the time of writing. The AI committed, pushed and deployed nothing, and only read the Render account.

---

## 6. Developer Decisions and Code Review

**Standing instructions the author gave the AI** (quoted from the prompts in section 11):

- "Do not assume that existing functionality works just because the code is present. Trace the actual implementation and verify it."
- "Do not unnecessarily rewrite working code or introduce unnecessary dependencies."
- "Do not claim that something is completed unless it has been implemented and verified."
- "Do not claim deployment is successful unless the live application has been tested and verified."
- "Do not add features merely to make the project look impressive. Prioritise correctness, reliability, maintainability, and actual assignment compliance."
- "dont commit yet after done all the part"; "leave everything uncommitted for you to review".

**Decision register.** "Explicit" means the answer is in the prompts in section 11.

| ID | Task | Decision | Outcome | Basis |
| --- | --- | --- | --- | --- |
| D1 | W6 | Paginate on the server or only document the limit | Build it on the server | Explicit |
| D2 | W6 | Past due dates | Keep accepting them | Explicit |
| D3 | W6 | Edit-order form | API-only; the UI must be user-friendly | Explicit |
| D4 | W6 | Commit per phase or not | Leave everything uncommitted for review | Explicit |
| D5 | W6 | Upgrade Zod to 4.x for GHSA-mrhx-c7xc-m3w5 | Deferred; the one exposed array schema is de-duplicated and capped; advisory documented | Recorded as deferred; no separate author answer in the records |
| D6 | W6 | Keep row actions on one line on narrow screens | Tried, measured at 1,024 px, reverted | AI, from measurement |
| D7 | W7 | Add JWT authentication | Yes ("Add JWT login") | Explicit |
| D8 | W7 | Deployment | AI prepares, author deploys ("Prepare it, you deploy") | Explicit |
| D9 | W7 | Brief's create form has three fields; API required SKU and workstation | Make them optional | Explicit; the author's reply was the instruction block and the AI took the option it had recommended |
| D10 | W7 | When to commit | After all parts are done | Explicit |
| D11 | W7 | `httpOnly` cookie instead of `sessionStorage` | Deferred; trade-off documented | Recorded as deferred |
| D12 | W7 | Token revocation | Documented as a limitation | Recorded as deferred |
| D13 | W9 | Row actions: restyle with all visible (A) or hide some behind "More" (B) | Option A | Explicit |
| D14 | W9 | Add summary cards, last-updated time, sticky header | Yes ("add on the new features") | Explicit |
| D15 | W9 | Wording changes (tests updated to match) | Allowed ("ok") | Explicit |
| D16 | W9 | Focus return in Safari after closing the dialog | Left as it was (matches the old `confirm()`) | AI recommendation, not tested in Safari |
| D17 | W9 | Commits | Author committed the frontend; AI committed `.gitignore` at the author's request | Explicit |
| D18 | W10 | Production password | Not copied into the repository or this log | AI, following the instruction on credentials |
| D19 | W11 | Change sorting? | No; it is not a bug | AI finding; author approved the plan |
| D20 | W11 | CI, linting, audit trail | Add CI only; linting and audit trail left optional | Author approved the plan |
| D21 | W13 | Production database for the Render API | "Render Postgres, free" (it expires 30 days after creation; the README documents this and the upgrade path) | Explicit |
| D22 | W13 | What the AI may do on Render and GitHub once the tests pass | "Ask me at each step": ask before creating the database, before committing and before pushing | Explicit |
| D23 | W13 | Produced quantity when an order is completed | "Fill to planned (Recommended)" | Explicit |
| D24 | W13 | The three deployment steps of D22 | Creating the free Render database approved; the author commits and pushes by hand, and the push makes the Blueprint create the database | Explicit |

**Review gates.** (1) Nothing committed until the author reviewed it (W6–W7). (2) Reviewer sub-agent after W6, W7 and W9 (section 8). (3) Every documentation claim checked against running code or configuration, not written from memory (W7, W10, W12). (4) The author ran the commits `30a75fc`, `4e3c68d`, `4d72ffe`.

---

## 7. Testing and Verification Evidence

**Re-run for this revision (Local, 2026-12-04, Windows, Node v24.14.0, `TZ=UTC`):**

| Check | Command | Result |
| --- | --- | --- |
| Backend tests and coverage | `cd backend && npm run test:coverage` | 9 files, **241 passed**. Statements 97.71%, branches 94.69%, functions 94.64%, lines 97.71% |
| Frontend tests and coverage | `cd frontend && npm run test:coverage` | 16 files, **221 passed**. Statements 97.54%, branches 92.09%, functions 86.59%, lines 97.54% |
| Frontend production build | `cd frontend && npm run build` | Succeeds: 54 modules; JS 135.89 kB (48.81 kB gzip), CSS 30.39 kB (5.75 kB gzip) |

Coverage uses V8 and excludes `backend/src/server.js` (process entry point, exercised manually) and `frontend/src/main.js`. **No coverage threshold is configured**: the numbers are reported, not enforced.

**Recorded earlier (not re-run in this revision):**

| Evidence | Task | Environment | Result |
| --- | --- | --- | --- |
| Regression tests written first for each defect | W6, W7 | Local | Failed for the right reason, then passed |
| Every endpoint and error case, curl against a 5,000-order database | W6 | Local | As specified |
| List-endpoint timing at 10k, 50k and 100k orders | W6 | Local | In the README's Scalability section |
| Browser walkthrough of create, validation, filters, sort, paging, confirmations | W6 | Local | No console errors |
| Rehearsed deployment (production-mode API plus separately served build) | W7 | Local | Sign-in, cross-origin load, create, start (+5), reload, tampered token, sign-out all as expected |
| Unauthenticated and forged-token requests; foreign-origin preflight | W7 | Local | `401`; no CORS approval |
| Layout 320–1,440 px; text contrast on 10 states, about 1,650 checks | W9 | Local | No overflow; nothing under 4.5:1 |
| Clean-clone run of both suites and the build, repeated with `TZ=UTC` | W11 | Local | 241 / 221 passed; build succeeded |
| 127 relative imports compared with file names (letter case) | W11 | Local | All match |
| `npm audit` | W7, W10 | Local | Only production advisory is the documented Zod one |
| `GET /api/health` returns `200`; `GET /api/orders` without a token returns `401 AUTH_REQUIRED`; foreign-origin preflight gets no CORS approval | W10 | **Live** (Render) | As expected, 2026-12-04 |
| End-to-end in a browser on the Vercel deployment: bad and good sign-in, 9 orders loaded, order created, started (score 43), reload, deleted, sign-out | W10 | **Live** (Vercel + Render) | As expected, 2026-12-04; the live test did not cover other browsers or sustained use |

**Not done** (also in section 10): screen-reader testing; an axe or Lighthouse audit; any browser other than Chromium; `actionlint`; running the suites on Linux; a run of the CI workflow on GitHub; linting (no linter is configured); coverage thresholds; committed end-to-end browser tests (browser checks were manual or scripted outside the repository); any human code review.

**W13 (Local, 2026-12-05, Windows, Node v24.14.0, `TZ=UTC`):**

| Check | Command or method | Result |
| --- | --- | --- |
| Backend tests and coverage | `cd backend && npm run test:coverage` | 25 file runs: 17 on SQLite, and the 8 database test files again on PGlite. **542 passed** (349 + 193). Statements 95.82%, branches 94.55% (625 of 661), functions 96.2%, lines 95.82% |
| Frontend tests and coverage | `cd frontend && npm run test:coverage` | 26 files, **341 passed**, no warnings. Statements 98.41%, branches 91.17%, functions 91.26%, lines 98.41% |
| Frontend production build | `npx vite build` | Succeeds: 72 modules; JS 163.62 kB (56.92 kB gzip), CSS 44.47 kB (7.61 kB gzip) |
| Score formula unchanged | Committed and current `priorityScore.js` on the same 5,000 generated orders, at two dates | 0 differences |
| Upgrade of an existing database | The API started on the author's local SQLite file (backed up first) | Every order kept; progress and history filled in |
| Data kept across a restart | Local API restarted on the same SQLite file | Changes still there |
| Browser | Local API (`npm start`) and Vite, Chromium, 320, 1,024 and 1,440 px | New views without sideways overflow; no console errors |

**Not done in W13:** the deployment and a restart test on Render; any run against a PostgreSQL server; a script-measured contrast check of the new views. (The figures above are from the final run, after the fixes from the W13 reviews in section 8, rows 23–27.)

---

## 8. Independent Review and Bug Fixes

"Independent review" here means a separate reviewer sub-agent reading the diff. It is an AI, so it supplements the author's review and does not replace it. Its findings were reproduced before they were acted on.

| # | Task | Finding | How found | Resolution |
| --- | --- | --- | --- | --- |
| 1 | W6 | Search treated `%` and `_` as wildcards | AI audit, reproduced | Wildcards escaped; test first |
| 2 | W6 | Order numbers sorted as text | AI audit | Natural-order collator; test first |
| 3 | W6 | Duplicate order number detected from error message text | AI audit | Detect by error code; store uppercase; test first |
| 4 | W6 | Request body over 1 MB returned `500` | Reviewer | Now `413 PAYLOAD_TOO_LARGE`; test first |
| 5 | W6 | `quantity: true` stored as 1 | Reviewer | Only JSON numbers and digit strings accepted; test first |
| 6 | W6 | Ids such as `1e3` or `0x10` read as 1000 and 16 | Reviewer | Ids, `page` and `pageSize` accept plain digits only; test first |
| 7 | W7 | (Medium) An order action in flight at sign-out could finish in the next session, show its message and reload the list | Reviewer | Replies from an ended session are ignored; test first |
| 8 | W7 | (Low) A late 401 from an old token could sign out a user who had just signed in again | Reviewer | Only a 401 for the token currently in use ends the session; test first |
| 9 | W7 | (Low) The stand-in hash for unknown usernames was created lazily, so the first such attempt was slower than a wrong password | Reviewer | Prepared when the service starts; test first |
| 10 | W7 | Tokens survive sign-out and password changes until they expire; proxy hop count behind Render unverified | Reviewer | **Documented, not changed** |
| 11 | W7 | Passwords over bcrypt's 72-byte limit are truncated | Reviewer | **Accepted:** the stored password is capped at 72 bytes, so there is no practical effect |
| 12 | W9 | At 1,024 px the table was 1,049 px wide in a 959 px card, cutting off Actions | Browser measurement | Text wraps, notes limited to one line, smaller padding at that width |
| 13 | W9 | Pagination buttons pushed the page sideways under about 340 px | Browser measurement | Buttons wrap |
| 14 | W9 | A persistent error message covered the "Next" and "Last page" buttons, including for keyboard focus | Reviewer note, confirmed in the app | Page leaves room while an error shows; has a test |
| 15 | W9 | Idle "↕" sort arrow contrast 4.34:1 against 4.5:1 required | Contrast script | Uses the header text colour |
| 16 | W9 | "1 day overdue" hint split over two lines on wide screens | Browser measurement | Stays on one line |
| 17 | W9 | Five other reviewer notes (for example no fade on the confirm dialog while the list reloads) | Reviewer | Tested against the running app; not problems, or left alone |
| 18 | W11 | Is in-memory sorting a correctness bug? | AI check | No: the order is correct across pages (existing test); a scaling trade-off only |
| 19 | W13 | The README's list example gave an average score of 55; the committed code gives 53 for the same generated orders | AI check while updating the README | Example corrected. The scores themselves are identical before and after W13 |
| 20 | W13 | Inside the detail panel, the edit form's title was an `h2` below the panel's `h3` sections | AI check | `OrderForm` takes a `headingLevel`; the panel passes 4; tests updated and added |
| 21 | W13 | While adding the export button to `App.vue`, the AI removed the `results-help` class and its CSS rule by mistake | AI, reviewing its own diff | Restored |
| 22 | W13 | Two code comments named `src/db/index.js`, which does not exist | AI check while updating the README | Now point to `SqlClient` in `src/config/database.js` |
| 23 | W13 | An order id above 2,147,483,647, or a NUL character in a text field or the `search` or `workstation` filter, passed validation. SQLite then answered 404 or saved it; PostgreSQL would answer 500 | Reviewer (code), medium. Reproduced: the new tests got 500 on PGlite and 404, 200 or 201 on SQLite. The AI added the sign-in username, which had the same gap | Refused in validation with 400 on both databases; tests first |
| 24 | W13 | A save refused with 404 or 409 (the order deleted, completed or cancelled elsewhere) left the list and the detail panel out of date, with the edit form still open | Reviewer (code), low. Reproduced in store and panel tests | The list and the open order are reloaded before the error is shown; for a closed order the panel says "Not saved." and moves focus to Close; tests first |
| 25 | W13 | Esc while editing in the detail panel closed the whole panel and dropped the typed changes | Reviewer (code), low | Esc now closes only the edit form, like its Cancel button; the typed changes are still dropped, as with Cancel. Test first |
| 26 | W13 | TLS depends on the `sslmode` in the URL; only sign-in is rate limited and the export has no row cap; the copy tool upgrades its source SQLite file in place and, without `--from`, reads `DB_PATH` | Reviewer (security), all low | Documented in the README (copy tool, database access, known limitations); no code change |
| 27 | W13 | Left unverified by the code reviewer: does Render accept a database with no `ipAllowList`, and does `sslmode=verify-full` work on Render's external URL? | Reviewer (code) | Render's Blueprint documentation: allowed, and the database then accepts any IP that has the password (the README now says so). The second can only be tried against a real database; the README says it is untried and gives a weaker fallback |

The W9 review found no functional regressions and nothing critical or high (six low-severity notes in total). The W6 and W7 reviews found nothing critical or high. The W13 code and security reviews also found nothing critical or high: one medium finding (row 23), two low code findings (rows 24–25) and three low security notes (row 26). **Process note (W10):** the first live delete attempt failed because the script looked for the wrong dialog role; the AI confirmed the test order still existed before finishing the clean-up. **Tooling note (W9):** `npm run dev` for the backend once restarted mid-request, which appeared as an HTTP 500 on sign-in; `npm start` was stable, so it was a local tooling issue, not a code defect.

---

## 9. Deployment and CI/CD

**Topology.** Vercel serves the static Vue build and calls the Render-hosted API over HTTPS (`VITE_API_BASE_URL`, including `/api`). The API reads its settings from environment variables. `render.yaml` sets Node 24.14.0, `NODE_ENV=production` and `TRUST_PROXY=1`, and Render generates `JWT_SECRET`. `CORS_ORIGIN` is set to the Vercel origin. The README lists the live URLs and the full steps.

**Persistence.** The Render free plan has no persistent disk, so the SQLite file is lost on redeploy, restart or idle spin-down, and the service restarts with the 9 sample orders. This is documented in the README. A paid instance with a disk, or PostgreSQL, is the proposed fix and is **not** implemented. *Updated in W13:* `render.yaml` now adds a free Render PostgreSQL database and passes its internal URL to the API as `DATABASE_URL`. It is **not deployed yet**: creating the database and pushing wait for the author's approval (D22), and persistence across a restart on Render is still to be verified.

**Who did what.** The AI prepared the configuration (W7). The author created the hosting projects and deployed. The AI's access to Render in W10 was read-only, and so was its access in W13 (the Blueprint and the service's settings).

| Check | Environment | Result |
| --- | --- | --- |
| Deployed setup rehearsed with a production-mode API and a separately served build | Local (W7) | Passed |
| Health, unauthenticated `401`, no CORS approval for a foreign origin | **Live** (W10) | Passed |
| Full browser flow on the Vercel production URL | **Live** (W10) | Passed |
| CI workflow commands on a clean clone | Local (W11) | Passed |
| CI workflow on GitHub Actions | Not checked | Committed and pushed in `e64aa2e`; its runs on GitHub were not checked from this machine, and `actionlint` was not run (updated in W13) |
| W13 test suites, build, database upgrade, browser checks | Local (W13) | Passed (section 7) |
| PostgreSQL on Render, data kept after a restart | **Live**, not done | Waiting for the author's approval (D22) |

**CI as written.** `.github/workflows/ci.yml` runs on push to `main` and on pull requests. Two jobs on `ubuntu-latest` with Node 24.14.0 and an npm cache: backend (`npm ci`, `npm test`) and frontend (`npm ci`, `npm test`, `npm run build`). There is no lint step, no coverage gate and no deployment step in the workflow.

---

## 10. Limitations and Outstanding Improvements

**Completed work with known limits (documented)**

- The score is a transparent rule set, not a trained model. Sorting happens in memory because the score depends on the date; it is measured up to 100k orders and will need redesign well beyond that.
- Tokens are not revocable before they expire; they are stored in `sessionStorage`.
- The Render free web service takes up to about a minute to start after idle. Until W13 is deployed it also loses its data on restart; after that the data is in a free PostgreSQL database that expires 30 days after creation unless upgraded (README, "Database on Render").
- Accessibility work covered contrast, focus, labels, `aria-sort` and live regions, checked by scripts and a browser. No screen-reader test, no axe or Lighthouse audit, no browser other than Chromium.
- All reviews of the AI's work were by the author and by AI reviewer sub-agents. No human peer review is recorded.

**Not implemented (proposals only)**

- Linting. No linter or lint script exists.
- A coverage threshold or a CI coverage gate.
- Committed end-to-end browser tests.
- Upgrading Zod to 4.x; `httpOnly` cookie with CSRF protection; token revocation or refresh tokens.
- Caching, and a database-side score for very large tables. (A persistent database on Render and an order history are implemented in W13; the database is not deployed yet.)
- The cold-start "waking up the server" notice: approved at 20:26 (W10a) but **not present in the code** (only a README note describes cold starts).

**Open items for the author to confirm**

1. **File name.** The request referred to `AI_USAGE.md`. The existing file, linked from the README, is `docs/ai-usage-log.md`; it was updated in place and no second file was created.
2. **W1–W5.** The prompts, the replies and the model for the initial build are not available. If an AI tool was used and a record exists, supply it. If no record exists, this section stays as it is.
3. **W10a.** Whether its findings should be summarised here, and the questions behind the five numbered answers at 20:26.
4. **Cold-start notice.** Implement it, or record that it was dropped.
5. **W11 and CI.** Committed and pushed in `e64aa2e`; check the workflow's runs on GitHub, which are not visible from this machine (updated in W13).
6. **Side sessions.** Confirm that the git-commit side conversations (Sonnet 5.5 and Haiku 5.5) changed no project file, as the commit history suggests.
7. **Who ran `4d72ffe`.** The records show no AI commit command for it; confirm it was the author.
8. **W13 deployment.** The database is approved, and the author commits and pushes (D24). After the push, check that the Blueprint sync creates the database (its previous sync, on 12-03, ended in "error") and that the API's startup log says PostgreSQL. Then run the live restart test.

---

## 11. Original AI Prompts and Relevant Outputs

Prompts are verbatim. "AI output" is a summary of what the AI returned, not a transcript; what was then implemented is in section 5. The initial build (W1–W5) has no recorded prompts, and the AI's questions are paraphrased as the earlier log gave them.

| Time | Prompt | Task |
| --- | --- | --- |
| 12-03 14:06 | `/ecc:plan` "Please conduct a thorough review of my existing Production Order Dashboard…" | W6 |
| 12-03 14:23 | "proceed with make no mistake 1. yes 2. build it on the server …" | W6 |
| 12-03 19:26 | Pasted the assignment brief; "2. yes write with details 3. dont commit yet …" | W7 |
| 12-03 20:57 | JWT, "Prepare it, you deploy", and the instruction block for all three optional features | W7 |
| 12-04 02:45 | "concise it too long just keep important one"; "how to git commit all command" | W8 |
| 12-04 12:36 | `/plugin ui-ux-pro-max` "Use the UI/UX Pro Max skill to thoroughly analyse my existing dashboard…" | W9 |
| 12-04 15:12 | "1. option a 2. add on the new features 3. ok make no mistake" | W9 |
| 12-04 16:50 | Pasted: "I want you to conduct a thorough review of my existing project and update the documentation…" | W10 |
| 12-04 18:33 | Pasted: "Act as a Principal Full-Stack Engineer and Hiring Reviewer…" | W10a |
| 12-04 20:36 | "run back previous session that havent finish yet"; "yes and make no mistake" | W11 |
| 12-04 22:09 | Pasted: "I want you to professionally review and improve my existing `AI_USAGE.md`…" | W12 |
| 12-05 16:26 | Pasted: "I have reviewed my existing Production Order Dashboard and compared the README against the new development requirements…" | W13 |
| 12-05 16:36 | Answers to three questions: "Render Postgres, free"; "Ask me at each step"; "Fill to planned (Recommended)" | W13 |
| 12-05 17:48 | "continue and make no mistake" | W13 |
| 12-05 23:44 | "yes i appove creating the free database and step 2 and 3 i manually do it" | W13 (D24) |

### W6 prompts (12-03)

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

**AI output (summary).** An audit and a phased plan, then five questions before any code changed: (1) paste the assignment brief; (2) build pagination on the server, or only document the limit; (3) add an edit-order form only if the brief requires one; (4) keep accepting past due dates; (5) commit per phase, or leave everything uncommitted.

**Author's reply:**

```text
proceed with make no mistake
1. yes
2. build it on the server
3. ok and make sure my UI/UX is user friendly
4.  Keep accepting them
5. leave everything uncommitted for you to review
```

The brief itself was pasted later (W7). The work continued in a new session with:

> can u continue previous issues that u still solving

### W7 prompts (12-03)

**Prompt 1.** The log kept this abbreviated form of the paste:

```text
1. <the full assignment brief, pasted: Task Description; 1. Frontend (Vue.js); 2. Backend (Node.js);
   3. Testing; 4. Scalability and Architecture; 5. Documentation; 6. Optional (Good to Have)>
 this is the assignment brief
2. yes write with details
3. dont commit yet after done all the part
make no mistake
```

"2. yes write with details" answered the AI's question about this log: write it in detail, with the real prompts.

**AI output (summary).** A line-by-line comparison of the brief with the code (gaps listed in W7), then three questions. The author's answers, verbatim:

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

### W8 prompts (12-04)

The session's opening request is not in the saved transcript text (it was probably a command), so it is not shown. The two follow-ups:

> concise it too long just keep important one

> how to git commit all command

### W9 prompts (12-04)

<details>
<summary>"Use the UI/UX Pro Max skill to thoroughly analyse my existing dashboard…" (full text)</summary>

```text
Use the **UI/UX Pro Max skill** to thoroughly analyse my existing dashboard and evaluate its overall UI/UX quality.

### Phase 1: Analyse the Existing Dashboard (No Code Changes)

Before modifying anything:

1. Analyse the current UI structure, overall visual design and user experience.
2. Identify the frontend framework, technology stack and UI component libraries used.
3. Evaluate the layout, colour palette, typography, spacing, navigation, consistency and responsiveness.
4. Identify inconsistent components, confusing interactions and poor UX patterns.
5. Evaluate the dashboard from the perspective of non-technical stakeholders who may not have technical knowledge.
6. Identify areas where the interface could be simplified to make information easier to understand, navigate and interpret.
7. Recommend a professional, consistent design system suitable for this dashboard.

### Phase 2: Improve Usability for Non-Technical Stakeholders

The dashboard should be professional, intuitive and user-friendly, especially for users without technical backgrounds.

Prioritise:

- **Simple navigation:** Make it easy for users to find the information and features they need.
- **Clear information presentation:** Present important information using understandable labels, meaningful visualisations and well-organised sections.
- **Easy-to-understand terminology:** Avoid unnecessary technical jargon and complicated descriptions.
- **Visual hierarchy:** Highlight important information, key metrics, statuses and actions.
- **Consistent interface:** Maintain consistent buttons, forms, tables, filters, icons and components.
- **Responsive design:** Ensure the dashboard works properly on desktop, tablet and mobile devices.
- **Intuitive interactions:** Provide clear feedback, loading states, error messages and confirmation messages.

### Phase 3: Strictly Preserve Existing Functionality

**This is a critical requirement. Do not remove, break, replace or change any existing dashboard functionality.**

Preserve all existing:

- Features and functionality.
- Business logic and application workflows.
- API integrations and backend connections.
- Database operations and data structures.
- Authentication and authorisation mechanisms.
- Search, filtering, sorting and pagination.
- Forms, buttons, navigation and interactive components.
- Existing calculations, validation rules and data processing.
- Routing and existing user permissions.

The objective is to improve the visual design and user experience without changing how the application works.

You may reorganise layouts, improve styling, refine component structures and simplify the user experience, but all existing functions must continue working exactly as intended.

Do not introduce unnecessary dependencies or perform unrelated refactoring.

### Phase 4: Assessment and Implementation Plan

Before writing or modifying any code, provide a detailed assessment containing:

1. **Current Dashboard Assessment:** Existing strengths, weaknesses and UX problems.
2. **Stakeholder Usability Assessment:** Problems faced by non-technical users and recommended improvements.
3. **Design System Recommendation:** Recommended design style, colours, typography, spacing, component standards and visual hierarchy.
4. **Improvement Proposals:** Specific UI/UX changes for each dashboard section or component.
5. **Functionality Preservation Checklist:** Identify existing features that must remain unchanged.
6. **Implementation Roadmap:** Prioritised tasks with clear descriptions of what should be improved.
7. **Risk Assessment:** Identify areas where UI modifications could accidentally affect existing functionality.
8. **Testing Strategy:** Explain how to verify that existing features continue working after implementation.

### Important Instructions

- Do not modify any files during the analysis phase.
- Do not implement anything until you have presented the assessment and implementation plan.
- Inspect the existing source code before making recommendations.
- Base recommendations on the actual project structure rather than assumptions.
- Prioritise usability, clarity, consistency and accessibility over unnecessary visual decoration.
- Avoid generic AI-generated dashboard designs or excessive animations.
- Use UI/UX Pro Max design intelligence and relevant guidelines when making recommendations.

**Expected Outcome:**

I want a professional, modern, visually consistent and intuitive dashboard that non-technical stakeholders can easily understand and use without training.

The improvements should focus on the presentation, usability and user experience while preserving all existing dashboard functionality, business logic and application behaviour.

At this stage, I only want the detailed analysis and implementation plan. Do not modify the code yet.
```

</details>

**AI output (summary).** The eight-section assessment the prompt asked for (no files changed), then three questions: (1) row actions: restyle with every action visible (Option A) or hide some behind a "More" menu (Option B); (2) add summary cards that filter, a "last updated" time and an always-visible table header, or make visual changes only; (3) whether wording changes, which mean updating matching test checks, were acceptable.

**Author's reply:**

```text
1. option a
2. add on the new features
3. ok
make no mistake
```

Continuation prompts (a new session after the first ran out of context): "continue previous frontend design with details and make no mistake". After the author committed the frontend as `4e3c68d`: "i already git commit the frontend and still remain changes havent commit yet", then "add it to gitignore and commit".

### W10 prompt (12-04)

<details>
<summary>"I want you to conduct a thorough review of my existing project and update the documentation…" (full text)</summary>

```text
I want you to conduct a thorough review of my existing project and update the documentation to ensure it fully satisfies all the requirements below.

**Important: I have already completed the application, source code, database-related work, and testing materials. Do not assume that anything is missing or start creating everything from scratch. Inspect what I have already implemented first.**

### 1. Review Existing Documentation

Carefully inspect my existing README and project structure.

Verify that the README includes all the required sections:

1. **Setup Instructions**
   - Prerequisites and dependencies.
   - Installation instructions.
   - Environment variable configuration.
   - Database setup, if applicable.
   - Instructions to run the frontend and backend locally.

2. **Technical Decisions**
   - Explain the technologies, frameworks, databases and libraries used.
   - Explain why these technologies were selected.
   - Ensure explanations accurately reflect the actual implementation.

3. **High-Level Architecture**
   - Explain how the frontend, backend, API and database interact.
   - Include a simple architecture diagram if appropriate.
   - Ensure the diagram matches the actual source code and deployment structure.

4. **Scalability and Future Improvements**
   - Explain the current architecture's scalability.
   - Discuss potential improvements such as caching, load balancing, database optimisation and performance improvements.
   - Clearly distinguish existing implementations from future recommendations.

5. **Development Assumptions**
   - Document assumptions made during development.
   - Do not invent assumptions that cannot be verified.

### 2. Verify GitHub Repository Contents

Inspect the existing repository and verify that it contains:

- Frontend source code.
- Backend source code.
- Complete README documentation.
- Database schema and seed data, where applicable.
- Unit tests.
- Testing strategy and explanation.

Check whether the required files exist and whether the documentation correctly describes their actual locations and purposes.

Do not create duplicate files or unnecessarily restructure the repository.

### 3. AI Usage Log (Important)

Review my existing AI-assisted development records and ensure the README has a dedicated section titled **AI Usage Log**.

For each actual AI-assisted task, document:

- AI tool used (ChatGPT, Claude, Copilot or others).
- Exact prompt provided to the AI.
- Full AI response or relevant output received.
- How I incorporated, modified, reviewed or implemented the AI-generated suggestions.
- What was subsequently tested or verified.

Use actual available prompts and responses wherever accessible. Do not fabricate conversations, prompts, outputs or AI contributions.

If historical information is unavailable, clearly identify what information needs to be supplied rather than presenting invented records as facts.

### 4. Accuracy and Quality Assurance

This is particularly important:

- Cross-check every technical explanation against the actual source code.
- Ensure all setup instructions work with the current project structure.
- Verify that documented API endpoints, database information and dependencies are accurate.
- Check that frontend and backend instructions are consistent.
- Ensure architecture diagrams accurately represent the implementation.
- Check that all required sections are present and complete.
- Identify outdated, duplicated, incorrect or contradictory documentation.
- Do not claim that tests pass unless they have actually been executed successfully.
- Preserve existing correct documentation and improve it where necessary.

### 5. Update the Existing Files

After completing the review:

1. Provide a summary of the findings.
2. Identify missing or incorrect documentation.
3. Update the existing README directly.
4. Add or improve supporting documentation only when necessary.
5. Preserve all existing application functionality and source code.
6. Avoid unrelated code changes or unnecessary refactoring.
7. Run appropriate documentation and project checks.
8. Provide a final checklist mapping every assignment requirement to its corresponding README section, file or implementation evidence.

### Final Objective

I want my existing project and GitHub repository to be professionally documented, technically accurate and fully aligned with the assignment requirements.

**Do not rebuild what I have already completed. Review, verify, correct and improve my existing work.**

The final README must be clear, professional, comprehensive and suitable for technical evaluation by the hiring team.

Prioritise accuracy and completeness over simply making the documentation look finished. Do not mark any requirement as completed without supporting evidence.
```

</details>

**AI output (summary).** A findings summary, the corrected README and this log, and the live checks in W10. After that the author pasted the Vercel production URL and the production sign-in details. The password is not reproduced here or anywhere in the repository.

### W10a prompt (12-04)

<details>
<summary>"Act as a Principal Full-Stack Engineer and Hiring Reviewer…" (full text, from the session record)</summary>

```text
Act as a Principal Full-Stack Engineer and Hiring Reviewer evaluating this repository for a Senior Full-Stack Developer technical assessment at SuDu AI. Inspect the frontend, backend, database layer, tests, and documentation in detail, and evaluate the project across these seven criteria:

Code Quality: Audit clarity, modularity, folder structure, error handling, and adherence to DRY and SOLID principles.

Functionality: Verify that all core dashboard requirements (list, create, update) and validation/edge cases are completely and accurately implemented.

Scalability: Assess forward-thinking design for larger datasets or distributed systems (e.g., server-side pagination/filtering, database indexing, N+1 query avoidance, caching/statelessness).

Testing: Evaluate unit test quality, edge-case coverage, and the clarity of the testing strategy.

Documentation: Review the README and inline docs for completeness, clear stakeholder communication, and explicit documentation of AI usage.

Leadership & Ownership: Check whether key technical decisions, trade-offs, and system architecture choices are clearly articulated and justified for a senior engineer shaping SuDu AI’s architecture.

Bonus Features: Evaluate optional implementations (auth, AI features, deployment) and creative solutions aligned with SuDu AI’s mission.

For each criterion, provide: (a) what is done well, (b) specific gaps or weaknesses with exact file paths and line references, and (c) concrete fixes ranked by impact.
```

</details>

The author's reply at 20:26, which answers a numbered list not preserved in the saved text:

```text
1.add the cold start "waking up the server" message 
2.yes add on
3. yes
4. yess add on
5. yes
```

### W11 prompts (12-04)

> run back previous session that havent finish yet

> yes and make no mistake

**AI output (summary).** A proposal to check sorting first and then add CI, as described in W11.

### W13 prompts (12-05)

Pasted at 16:26:

```text
I have reviewed my existing Production Order Dashboard and compared the README against the new development requirements.

I do NOT want to rebuild the application or duplicate existing features.

Please focus on improving the existing project by implementing these specific missing features:

1. **Production Quantity Tracking**
   - Add completed quantity.
   - Calculate remaining quantity.
   - Calculate production progress percentage.
   - Display a progress bar.
   - Validate quantity updates.

2. **Complete Order Editing**
   - Implement the missing frontend edit form.
   - Reuse the existing PATCH API and OrderForm where appropriate.

3. **Priority Score Explanation**
   - Show why each individual order received its priority score.
   - Preserve the existing four priority tiers and scoring formula.

4. **Order Details and Activity History**
   - Add an individual order detail panel.
   - Show complete order information.
   - Record creation, editing, status changes and quantity updates.

5. **Dashboard Enhancements**
   - Improve the existing KPI summary.
   - Add orders requiring attention.
   - Add overdue and upcoming deadline filtering.
   - Add a production status chart.
   - Add planned versus completed production analytics.

6. **CSV Export**
   - Allow users to export production orders.
   - Respect the currently selected search and filters.

7. **Database Persistence**
   - Resolve the existing SQLite persistence limitation on Render.
   - Evaluate migration to PostgreSQL.
   - Preserve existing data and verify persistence after restarts.

Before implementation, inspect the entire repository and confirm which features already exist.

Keep the existing Vue 3, Pinia, Express, SQLite/PostgreSQL architecture and UI/UX Pro Max design system where appropriate.

Do not downgrade existing functionality, especially the priority scoring system, authentication, server-side pagination, filtering, validation and existing tests.

I prefer implementing these seven improvements properly rather than introducing many unnecessary ERP features.

After implementation, run the existing tests, add tests for new functionality, verify the frontend and backend integration, update README.md and verify the deployment.

Do not claim any feature is finished unless it has actually been implemented and tested.
```

**AI output (summary).** An inspection of the repository against the seven items, then three questions. The questions as recorded, with the author's answers at 16:36:

- "Production database for the Render API (fixing the data loss on restart). Render's docs: a FREE Render Postgres expires 30 days after creation and is deleted with its data 14 days later (no backups); the smallest paid plan has no expiry. Which should the deployment use?" **Answer:** "Render Postgres, free"
- "Render and GitHub actions: pushing to main redeploys the live API (Render) and frontend (Vercel). What may I do once all tests pass locally?" **Answer:** "Ask me at each step"
- "Quantity rule: when an order is marked Complete, what happens to its completed (produced) quantity?" **Answer:** "Fill to planned (Recommended)"

At 17:48, after the first session ran out of context:

> continue and make no mistake

**AI output (summary).** The remaining work and checks described in W13, then the code and security reviews and their fixes (section 8, rows 23–27), and a request to approve the first of the three deployment steps.

At 23:44, answering that request:

> yes i appove creating the free database and step 2 and 3 i manually do it

**AI output (summary).** Recorded as D24; checked what the commit would contain and read the Blueprint's status (read-only); handed the commit and push to the author with checks to run afterwards.

