# AI Usage Log

This document records how AI assistance was used during the design, implementation, and verification of **Production Order Dashboard**, along with engineering trade-offs, manual reviews, and verification checkpoints.

---

## Session Summary

- **Project**: `production-order-dashboard`
- **Architecture**: Layered Express + `node:sqlite` backend, Vue 3 + Pinia + Vite frontend
- **Key Focus**: Clean separation of domain logic (`statusTransitions.js`, `priorityScore.js`), parameterized SQL persistence, strict Zod input validation, and test coverage across unit, API integration, and UI component layers.

---

## Log Entries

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
- **Checks Executed**:
  - Backend unit tests (`backend/tests/orders.service.test.js`)
  - Backend API integration tests (`backend/tests/orders.api.test.js`)
  - Frontend component tests (`frontend/tests/OrderTable.spec.js`)
  - Production frontend bundle check (`vite build`)
