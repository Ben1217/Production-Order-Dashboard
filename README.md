# Production Order Dashboard

A full-stack shop-floor **Production Order Dashboard** built with **Node.js + Express + SQLite (`node:sqlite`)** on the backend and **Vue 3 + Pinia + Vite** on the frontend. It features a clean layered architecture, explicit state-machine validation for manufacturing status transitions, deterministic dynamic priority scoring, and automated backend and frontend test suites.

---

## Architecture Overview

```text
production-order-dashboard/
├── README.md
├── docs/
│   └── ai-usage-log.md              # Structured AI collaboration & decision log
├── backend/
│   ├── package.json
│   ├── .env.example
│   ├── src/
│   │   ├── app.js                   # Express app factory (testable without port binding)
│   │   ├── server.js                # Process entrypoint, env loading, graceful shutdown
│   │   ├── config/database.js       # node:sqlite connection & schema initialization
│   │   ├── db/
│   │   │   ├── schema.sql           # DDL for production_orders & indexes
│   │   │   └── seed.js              # Idempotent realistic shop-floor seed data
│   │   ├── domain/
│   │   │   ├── statusTransitions.js # Manufacturing status state machine
│   │   │   └── priorityScore.js     # Deterministic priority score & urgency calculation
│   │   ├── validation/
│   │   │   └── order.schemas.js     # Zod schemas for request body, params, and queries
│   │   ├── repositories/
│   │   │   └── orders.repository.js # Parameterized SQLite queries
│   │   ├── services/
│   │   │   └── orders.service.js    # Business logic, enrichment, sorting, summaries
│   │   ├── controllers/
│   │   │   └── orders.controller.js # HTTP request parsing & response formatting
│   │   ├── routes/
│   │   │   └── orders.routes.js     # REST route definitions
│   │   └── middleware/
│   │       └── errorHandler.js      # Custom errors, Zod normalization, 404/500 handler
│   └── tests/
│       ├── orders.service.test.js   # Domain & service unit tests
│       └── orders.api.test.js       # HTTP integration tests with in-memory SQLite
└── frontend/
    ├── index.html
    ├── vite.config.js
    ├── package.json
    ├── src/
    │   ├── api/ordersApi.js         # Fetch client with structured error handling
    │   ├── stores/orders.js         # Pinia store for orders, filters, & mutations
    │   ├── constants/orderStatuses.js # Status labels, tones, and the "active" set
    │   ├── components/
    │   │   ├── OrderForm.vue        # Create production order form with validation
    │   │   ├── OrderTable.vue       # Sortable, scannable order table
    │   │   ├── StatusBadge.vue      # Accessible status pill indicator
    │   │   ├── StatusFilter.vue     # Multi-select status filter dropdown with counts
    │   │   └── StatusToggleButton.vue # State-machine-aware transition actions
    │   ├── App.vue                  # Dashboard shell, KPI strip, filters
    │   └── main.js                  # Vue + Pinia bootstrap
    └── tests/
        ├── OrderTable.spec.js       # Component tests (Vitest + @vue/test-utils)
        ├── StatusFilter.spec.js     # Status filter dropdown behaviour & accessibility
        ├── ordersStore.spec.js      # Pinia store filters & stale-response handling
        └── ordersApi.spec.js        # API client query-string building
```

---

## Prerequisites

- **Node.js `>= 22.5.0`** (tested on Node `v24.14.0`, using built-in `node:sqlite`)
- **npm `>= 10`**

No external database server is required—SQLite runs embedded and initializes automatically from `backend/src/db/schema.sql`.

---

## Quick Start

### 1. Backend Setup

```bash
cd production-order-dashboard/backend
cp .env.example .env
npm install
npm run seed
npm run dev
```

The API server runs by default at `http://localhost:3001`.

### 2. Frontend Setup

In a second terminal:

```bash
cd production-order-dashboard/frontend
npm install
npm run dev
```

The Vite dev server runs at `http://localhost:5173` and proxies `/api/*` requests to `http://localhost:3001`.

---

## Domain Rules

### Status Lifecycle (`statusTransitions.js`)

Production orders follow an enforced manufacturing state machine:

| Current Status | Allowed Transitions | Primary Toggle Action |
| --- | --- | --- |
| `pending` | `in_progress`, `on_hold`, `cancelled` | **Start** (`in_progress`) |
| `in_progress` | `on_hold`, `completed`, `cancelled` | **Complete** (`completed`) / **Hold** (`on_hold`) |
| `on_hold` | `in_progress`, `cancelled` | **Resume** (`in_progress`) |
| `completed` | *(none — terminal)* | Disabled |
| `cancelled` | *(none — terminal)* | Disabled |

Invalid transitions return `409 Conflict` with error code `INVALID_STATUS_TRANSITION`.

### Priority Score (`priorityScore.js`)

Active orders receive a computed score from **1 to 100** (terminal orders `completed` and `cancelled` score **0**):

- **Priority Tier Base Weight**: `low` (+10), `normal` (+25), `high` (+45), `urgent` (+65)
- **Due Date Urgency**:
  - Overdue: `+35` plus `+2` per overdue day (capped at `+45`)
  - Due today: `+30`
  - Due in 1 day: `+24`
  - Due in 2–3 days: `+16`
  - Due in 4–7 days: `+8`
- **Batch Volume Factor**: `min(10, floor(log10(max(1, quantity)) * 4))`
- **Execution State Modifier**: `in_progress` (+5 continuity bonus), `on_hold` (-10 deprioritization)

Resulting score bands: `critical` (80–100), `high` (60–79), `medium` (35–59), `low` (1–34), `none` (0 / terminal).

---

## REST API Reference

Base URL: `/api`

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Health check (`{ status: "ok" }`) |
| `GET` | `/api/orders` | List enriched orders + summary KPIs (`status`, `priority_tier`, `workstation`, `search`, `sortBy`, `sortDir`) |
| `GET` | `/api/orders/:id` | Fetch single enriched order |
| `POST` | `/api/orders` | Create a new production order (starts in `pending`) |
| `PATCH` | `/api/orders/:id` | Update editable metadata on a non-terminal order |
| `PATCH` | `/api/orders/:id/status` | Transition order status (`{ "status": "in_progress" }`) |
| `DELETE` | `/api/orders/:id` | Delete an order (`204 No Content`) |

### Filtering by Status

`status` accepts a single status, a comma-separated list, or `all` (the default). Repeated `status` parameters are also accepted, and duplicates are ignored. An empty value (`?status=`) also means all statuses, and `all` anywhere in the list wins (`?status=pending,all` returns every order).

```http
GET /api/orders?status=pending,in_progress,on_hold
```

Unknown statuses return `400 Bad Request` with `VALIDATION_ERROR`. `summary.total` and `summary.byStatus` always describe the whole board; `summary.filteredTotal` counts the orders that match the current filters.

### Example `POST /api/orders` Request

```json
{
  "product_name": "CNC Aluminum Housing",
  "sku": "SKU-CNC-402",
  "quantity": 120,
  "workstation": "Line A - CNC",
  "priority_tier": "high",
  "due_date": "2026-12-05",
  "notes": "Anodized finish inspection required"
}
```

---

## Running Tests

### Backend Tests (Service Unit + API Integration)

```bash
cd production-order-dashboard/backend
npm test
```

### Frontend Tests (Vue Component Specs)

```bash
cd production-order-dashboard/frontend
npm test
```
