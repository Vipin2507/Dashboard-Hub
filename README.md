# Buildesk Sales Hub

A modern sales and license management web application for managing leads, proposals, deals, customers, inventory, payments, delivery, and automation—with role-based access control (RBAC). Built for the Indian market with regions, teams, multi-role approvals, PDF proposals, and WhatsApp/email via **n8n** + **WAHA**.

---

## Table of contents

1. [Features](#features)
2. [Tech stack](#tech-stack)
3. [Architecture](#architecture)
4. [Project structure](#project-structure)
5. [Getting started](#getting-started)
6. [Available scripts](#available-scripts)
7. [Environment variables](#environment-variables)
8. [SPA routes (frontend)](#spa-routes-frontend)
9. [Dev proxies (Vite)](#dev-proxies-vite)
10. [Realtime WebSocket](#realtime-websocket)
11. [HTTP API reference](#http-api-reference)
12. [Analytics API (API key)](#analytics-api-api-key)
13. [End-to-end workflows](#end-to-end-workflows)
14. [Proposal lifecycle](#proposal-lifecycle)
15. [Deal lifecycle](#deal-lifecycle)
16. [Payments](#payments)
17. [Automation (templates, rules, outbound queues)](#automation-templates-rules-outbound-queues)
18. [Proposal follow-up & broadcast queues](#proposal-follow-up--broadcast-queues)
19. [Role-based access (RBAC)](#role-based-access-rbac)
20. [Demo data & credentials](#demo-data--credentials)
21. [Android app (Capacitor)](#android-app-capacitor)
22. [Deployment](#deployment)
23. [License](#license)

---

## Features

### Overview & dashboard

- **Dashboard** (`/`) — Summary metrics (proposals, revenue, pending approvals, active deals, overdue invoices, expiring subscriptions, open tickets) with **role-scoped** data and date-range filters.
- Visibility follows **SELF**, **TEAM**, **REGION**, or **ALL** per module and role (see [RBAC](#role-based-access-rbac)).

### Customer & sales

- **Customers** (`/customers`, `/customers/:id`) — Company/contact, GSTIN, region, notes, attachments, product lines, support tickets, activity, invoices; **Renewal & subscription tracker**.
- **Proposals** (`/proposals`) — Draft → share/submit → approval → send → win/cold/reject → create deal; PDF cover/terms editor; bulk import; **Send follow-up** (single + filtered bulk, server-side queue).
- **Deals** (`/deals`) — Linked to proposals/customers; stages, status, estimates, invoices, payment plans; soft/hard delete; audit log.
- **Delivery** (`/delivery`) — Delivery status per deal; AI memory history helpers.

### Operations

- **Payments** (`/payments`) — Installment catalog, assign plans, pay/confirm installments, overdue/history/remaining, audit.
- **Inventory** (`/inventory`) — Product/SKU CRUD and export (role-gated).

### Administration

- **Data Control Center** (`/admin/data-control`) — Super Admin bulk edit/import/export across modules.
- **Executive Performance** (`/admin/executive-performance`) — Executive KPIs + targets; open-proposal reminders (email/WhatsApp).
- **Analytics API** (`/admin/analytics-api`) — Super Admin create/revoke shareable read-only API keys for data analysts.
- **Users / Teams / Regions / Masters / Email log** — Org masters and notification log.

### Automation

- Templates (WhatsApp, email, SMS, in-app), local **Rules**, activity logs, settings (n8n + WAHA).
- **Actions panel** — Live **outbound jobs**: proposal follow-ups and broadcasts that keep running on the API after the browser tab closes.

### Auth

- Email + password login (`localStorage` session). Demo register into Zustand store.
- Super Admin can switch role / reset demo from the sidebar.

---

## Tech stack

| Layer | Technology |
| ----- | ---------- |
| Build | Vite |
| Language | TypeScript |
| UI | React 18 |
| Styling | Tailwind CSS |
| Components | shadcn/ui (Radix) |
| State | Zustand |
| Data fetching | TanStack Query |
| Forms | React Hook Form + Zod |
| Routing | React Router v6 |
| PDF | jsPDF (+ jspdf-autotable patterns) |
| Charts | Recharts |
| Backend | Express 5.x |
| Database | SQLite via better-sqlite3 |
| Realtime | WebSocket (`ws`) on `/ws` |
| Integrations | n8n webhooks, WAHA WhatsApp |

---

## Architecture

```
Browser (React SPA, Vite :8080)
    │
    ├─► Zustand (me, seed fallback, automation settings/logs client cache)
    ├─► TanStack Query (lists, dashboard, payments, outbound jobs, …)
    ├─► REST  → Express API (:4000) → SQLite (data/app.db)
    ├─► WS    → /ws  (invalidate queries on entity change)
    └─► Dev proxies
          /api  → :4000
          /ws   → :4000
          /waha → WAHA host
          /n8n  → n8n host
```

- **`src/lib/api.ts`** — Resolves `VITE_API_BASE_URL`; in production without env uses same-origin `/api`.
- **`DataBootstrapper`** in `App.tsx` — Loads regions/teams/users/notifications from API when available.
- **Outbound jobs** (`server/outboundJobs.js`) — Server-side send queue (email via n8n, WhatsApp via WAHA); PDFs stored under `data/outbound-pdfs/`.

---

## Project structure

```
buildesk-sales-hub-main/
├── data/                         # SQLite + outbound PDF temp files (runtime)
├── public/
├── server/
│   ├── Dockerfile
│   ├── db.js                     # Connection, WAL, schema apply, migrations, seeds
│   ├── schema.sql                # SQLite DDL (incl. outbound_jobs tables)
│   ├── index.js                  # Core REST + WS + mounts feature APIs
│   ├── paymentsApi.js
│   ├── dataControlApi.js
│   ├── subscriptionRenewalApi.js
│   ├── deliveryApi.js
│   ├── customerExtrasApi.js      # Notes, attachments, product lines
│   ├── groupsApi.js              # Sales groups (manager elevation)
│   ├── executivePerformanceApi.js
│   ├── salesTargetsApi.js
│   ├── outboundJobs.js           # Follow-up / broadcast server queue
│   ├── analyticsApi.js           # Read-only Analytics API + API keys
│   ├── integrationsProxy.js      # WAHA + n8n proxies for HTTPS/prod
│   └── middleware/interactionLogger.js
├── src/
│   ├── assets/proposal/          # PDF brand images
│   ├── components/               # Layout, dialogs, sheets, automation UI, …
│   ├── hooks/                    # Query hooks, realtime sync, workflow mutations
│   ├── lib/
│   │   ├── api.ts
│   │   ├── automationService.ts  # triggerAutomation, WAHA/n8n fire paths
│   │   ├── automationRules.ts
│   │   ├── automationEndpoints.ts
│   │   ├── proposalFollowUp.ts   # Templates + enqueue server jobs
│   │   ├── generateProposalPdf.ts
│   │   ├── generateEstimatePdf.ts / generateInvoicePdf.ts
│   │   ├── rbac.ts / dealPermissions.ts / dealStatus.ts / dealStage.ts
│   │   ├── seed.ts
│   │   └── …
│   ├── pages/                    # Route pages
│   ├── store/useAppStore.ts
│   ├── types/
│   ├── App.tsx                   # Routes + auth gate + QueryClient
│   └── main.tsx
├── docker-compose.yml
├── vite.config.ts                # Port 8080 + proxies
└── package.json
```

---

## Getting started

### Prerequisites

- Node.js **18+** and npm
- Optional: Docker (API container)

### Install

```bash
npm install
```

### Run SPA + API together

```bash
npm run dev:full
```

- App: **http://localhost:8080**
- API: **http://localhost:4000**
- DB: **`data/app.db`**

### Run separately

```bash
npm run server   # API :4000
npm run dev      # SPA :8080 (proxies /api and /ws to :4000)
```

### Docker (API only)

```bash
docker compose up --build -d api
```

Maps `4000:4000`, mounts `./data` → `/app/data`, sets `SQLITE_PATH=/app/data/app.db`.

---

## Available scripts

| Command | Description |
| ------- | ----------- |
| `npm run dev` | Vite SPA on **8080** |
| `npm run dev:full` | API + Vite concurrently |
| `npm run server` | Express API on **4000** |
| `npm run build` | Production **web** build → `dist/` |
| `npm run build:dev` | Development-mode build |
| `npm run build:android` | Vite build for Capacitor (`--mode android`) |
| `npm run android:sync` | Android web assets + `cap sync` |
| `npm run android:open` | Sync and open Android Studio |
| `npm run android:run` | Sync and run on device/emulator |
| `npm run preview` | Preview production build |
| `npm run lint` | ESLint |
| `npm run test` | Vitest once |
| `npm run test:watch` | Vitest watch |

---

## Environment variables

| Variable | Where | Description | Default |
| -------- | ----- | ----------- | ------- |
| `PORT` | API | Express listen port | `4000` |
| `SQLITE_PATH` | API | Absolute path to SQLite file | `<cwd>/data/app.db` |
| `VITE_API_BASE_URL` | SPA (build) | API origin for fetch | Dev: `http://localhost:4000`; prod without env: same-origin `""` |
| `N8N_WEBHOOK_BASE` | API | Fallback n8n webhook base if settings empty | example host in code |
| `WAHA_PUBLIC_URL` | API | Fallback WAHA base if settings empty | example host in code |
| `WAHA_API_KEY` | API | Fallback WAHA API key | — |
| `ANALYTICS_API_KEY` | API | Optional bootstrap read-only Analytics API key (`X-Api-Key`) | — |
| `VITE_API_INTEGRATIONS_ALT_HOST` | SPA | Optional alternate integrations host | — |
| `VITE_INTEGRATIONS_FALLBACK_ORIGIN` | SPA | Fallback origin for integration proxy | — |
| `VITE_INTEGRATIONS_INCLUDE_DASHBOARD_ORIGIN` | SPA | If `"true"`, also try dashboard origin for `/api/integrations` | off |

Use `.env` / `.env.local` at repo root. Only `VITE_*` is exposed to the client.

---

## SPA routes (frontend)

Defined in `src/App.tsx`. Authenticated routes wrap `RequireAuth` + `AppLayout`.

| Path | Page component | Purpose |
| ---- | -------------- | ------- |
| `/login` | `LoginPage` | Email/password login |
| `/register` | `RegisterPage` | Demo registration into Zustand |
| `/` | `DashboardPage` | KPIs, shortcuts, period filters |
| `/customers` | `Customers` | Customer list, import, filters |
| `/customers/:id` | `CustomerProfile` | Full profile + live proposals/deals/payments |
| `/proposals` | `Proposals` | Proposal CRM: filters, PDF, follow-up, deals |
| `/deals` | `DealsPage` | Deal pipeline, estimates, invoices, plans |
| `/delivery` | `DeliveryPage` | Delivery assignment/status |
| `/automation` | `Automation` | Templates, Rules, Logs, Settings, **Actions** (outbound jobs) |
| `/payments` | `Payments` | Payment center (v2 installments) |
| `/inventory` | `Inventory` | SKU inventory |
| `/users` | `UsersPage` | User admin |
| `/teams` | `TeamsPage` | Teams |
| `/regions` | `RegionsPage` | Regions |
| `/email-log` | `EmailLogPage` | Notification/email log UI |
| `/masters` | `MastersPage` | Product categories, subscription types, proposal formats, sales targets |
| `/admin/data-control` | `DataControlCenterPage` | Super-admin data grid |
| `/admin/executive-performance` | `ExecutivePerformancePage` | Executive analytics + reminders |
| `/admin/analytics-api` | `AnalyticsApiPage` | Create/revoke Analytics API keys |
| `*` | `NotFound` | 404 |

**Not wired in router (legacy):** `CustomersPage.tsx`, `ProposalsPage.tsx`, `PaymentsPage.tsx`, `Index.tsx`.

### Sidebar modules (`AppSidebar`)

Sales: Dashboard, Customers, Proposals, Deals, Delivery, Automation, Payments, Inventory.  
Admin: Users, Teams, Regions, Email Log, Masters, Data Control, Executive Performance, Analytics API.

---

## Dev proxies (Vite)

From `vite.config.ts`:

| Browser path | Target |
| ------------ | ------ |
| `/api/*` | `http://localhost:4000` |
| `/ws` | `ws://localhost:4000` |
| `/waha/*` | WAHA host (strip `/waha` prefix) |
| `/n8n/*` | n8n host (strip `/n8n` prefix) |

In production HTTPS, the SPA prefers **`/api/integrations/...`** proxies on the API (`server/integrationsProxy.js`) instead of calling n8n/WAHA from the browser directly.

---

## Realtime WebSocket

- Server: `WebSocketServer` on path **`/ws`** (`server/index.js`).
- Client: `src/hooks/useRealtimeSync.ts` connects and on `{ type: "change", entity }` invalidates TanStack Query keys (customers, proposals, deals, payments, inventory, notifications, subscriptions, delivery, users, teams, regions, dashboard, **outbound_jobs**).
- Outbound job progress broadcasts `entity: "outbound_jobs"`.

---

## HTTP API reference

Base: `http://localhost:4000` (or `VITE_API_BASE_URL` / same-origin).

### Auth & health

| Method | Path | Notes |
| ------ | ---- | ----- |
| POST | `/api/auth/login` | Email/password → user session payload |
| GET/POST | `/api/auth/browser-password-save` | Password-manager helper stubs |
| GET | `/api/health` | Liveness |
| GET | `/api/_debug/db-info` | Debug DB path |
| POST | `/api/_debug/force-reseed-users-teams` | Force reseed users/teams |

### Org masters

| Resource | Methods |
| -------- | ------- |
| `/api/regions` | GET, POST; `/:id` PUT, DELETE |
| `/api/teams` | GET, POST; `/:id` PUT, DELETE |
| `/api/users` | GET, POST; `/:id` PUT, DELETE |
| `/api/groups` | GET, POST; `/:id` PUT, DELETE (sales groups) |

### Notifications

| Method | Path |
| ------ | ---- |
| GET | `/api/notifications` |
| GET | `/api/notifications/reads` |
| POST | `/api/notifications` |
| POST | `/api/notifications/read` |
| POST | `/api/notifications/read-all` |

### Customers

| Method | Path |
| ------ | ---- |
| GET | `/api/customers` |
| GET | `/api/customers/:id` |
| POST | `/api/customers` |
| POST | `/api/customers/bulk` |
| PUT | `/api/customers/:id` |
| DELETE | `/api/customers/:id` |
| GET | `/api/customers/:id/notes-attachments` |
| POST | `/api/customers/:id/notes` |
| PUT | `/api/customers/:id/notes/:noteId` |
| DELETE | `/api/customers/:id/notes/:noteId` |
| POST | `/api/customers/:id/attachments` |
| DELETE | `/api/customers/:id/attachments/:attachmentId` |
| GET | `/api/customers/:id/attachments/:attachmentId/download` |
| GET/POST | `/api/customers/:id/product-lines` |
| POST | `/api/customers/:id/product-lines/bulk` |
| DELETE | `/api/customers/:id/product-lines/:lineId` |

### Proposals

| Method | Path | Notes |
| ------ | ---- | ----- |
| GET | `/api/proposals` | Query: `customerId`, `status` |
| POST | `/api/proposals` | Min total ₹25,000 for outbound statuses |
| POST | `/api/proposals/bulk` | Bulk create |
| PUT | `/api/proposals/:id` | Update (status/content) |
| DELETE | `/api/proposals/:id` | Delete |

### Deals

| Method | Path |
| ------ | ---- |
| GET | `/api/deals` |
| POST | `/api/deals` |
| POST | `/api/deals/bulk` |
| PUT | `/api/deals/:id` |
| POST | `/api/deals/bulk-mark-won` |
| GET | `/api/deals/:id/audit` |
| DELETE | `/api/deals/:id` | Soft delete |
| DELETE | `/api/deals/:id/hard` | Permanent delete |
| POST | `/api/deals/with-payment-plan` | Create deal + plan in one call |
| GET | `/api/deals/:id/payment-plan` | Deal installment plan |
| PUT | `/api/deal-installments/:id/payment` | Record installment payment |
| GET | `/api/deal-installments/:id/invoice` | Invoice payload/PDF data |
| PUT | `/api/deal-installments/:id/estimate-generated` | Mark estimate generated |

### Estimates

| Method | Path |
| ------ | ---- |
| GET | `/api/estimates/next-number` |
| GET | `/api/estimates/:estimateNumber` |
| POST | `/api/estimates` |

### Payment plan types (deal UI)

| Method | Path |
| ------ | ---- |
| GET | `/api/payment-plan-types` |

### Payments v2 (`server/paymentsApi.js`)

| Method | Path |
| ------ | ---- |
| GET/POST | `/api/payment-plans/catalog` |
| PUT/DELETE | `/api/payment-plans/catalog/:id` |
| GET/POST | `/api/payments/catalog` | Legacy alias |
| PUT/DELETE | `/api/payments/catalog/:id` | Legacy alias |
| GET | `/api/payments/deal/:dealId/summary-v2` |
| POST | `/api/payments/deal/:dealId/create-plan-v2` |
| GET | `/api/payments/customer/:customerId/summary-v2` |
| POST | `/api/payments/customer/:customerId/assign-plan` |
| POST | `/api/payments/installment/:id/pay` |
| PUT | `/api/payments/installment/:id/confirm` |
| GET | `/api/payments/overdue` |
| GET | `/api/payments/due` |
| GET | `/api/payments/history-v2` |
| GET | `/api/payments/remaining-v2` |
| GET | `/api/payments/audit-v2` |

Legacy payment-center routes also remain: customer summary/plan/payment/record confirm/history/remaining/audit (pre MoM).

### Inventory

| Method | Path |
| ------ | ---- |
| GET | `/api/inventory`, `/api/inventory/:id` |
| POST | `/api/inventory` |
| PUT | `/api/inventory/:id` |
| DELETE | `/api/inventory/:id` |

### Masters

| Resource | Methods |
| -------- | ------- |
| `/api/masters/product-categories` | GET, POST; `/:id` PUT, DELETE |
| `/api/masters/subscription-types` | GET, POST; `/:id` PUT, DELETE |
| `/api/masters/proposal-formats` | GET, POST; `/:id` PUT, DELETE |
| `/api/masters/sales-targets` | GET, PUT |

### Automation templates / logs / settings

| Method | Path |
| ------ | ---- |
| GET/POST | `/api/automation/templates` |
| PUT/DELETE | `/api/automation/templates/:id` |
| GET/POST | `/api/automation/logs` |
| PUT/DELETE | `/api/automation/logs/:id` |
| DELETE | `/api/automation/logs` | Bulk clear (e.g. failed) |
| GET/PUT | `/api/automation/settings` |

### Outbound jobs (follow-up / broadcast)

| Method | Path | Notes |
| ------ | ---- | ----- |
| GET | `/api/automation/outbound-jobs` | Recent jobs summary |
| GET | `/api/automation/outbound-jobs/:id` | Job + items |
| POST | `/api/automation/outbound-jobs` | Create (`kind`: `proposal_follow_up` \| `broadcast`) |
| POST | `/api/automation/outbound-jobs/:id/items/:itemId/pdf` | Multipart PDF upload |
| POST | `/api/automation/outbound-jobs/:id/start` | Start server worker |
| POST | `/api/automation/outbound-jobs/:id/cancel` | Stop remaining items |

Default gap between email and WhatsApp (and between recipients): **5 minutes** (`PROPOSAL_FOLLOW_UP_GAP_MS` / server `DEFAULT_GAP_MS`).

### Analytics API keys (admin)

| Method | Path | Notes |
| ------ | ---- | ----- |
| GET | `/api/admin/analytics-keys` | List keys (prefix only); Super Admin (`actorRole`) |
| POST | `/api/admin/analytics-keys` | Create key; returns plaintext **once** |
| POST | `/api/admin/analytics-keys/:id/revoke` | Revoke key |

### Integration proxies (`server/integrationsProxy.js`)

| Method | Path |
| ------ | ---- |
| POST | `/api/integrations/waha/sendText` (also `/integrations/waha/sendText`) |
| GET | `/api/integrations/waha/sessions` |
| POST | `/api/send-media` | WAHA sendFile with uploaded PDF |
| POST | `/api/integrations/n8n/webhook/buildesk-health` |
| POST | `/api/integrations/n8n/webhook/buildesk-email` |
| POST | `/api/integrations/n8n/webhook/:segment` | Generic forward |
| GET | `/api/integrations/n8n/webhook/buildesk-health` |
| GET | `/api/integrations/n8n/webhook/buildesk-email` |
| GET | `/api/integrations/ping` |

### Delivery & AI memory

| Method | Path |
| ------ | ---- |
| GET | `/api/delivery/deal/:dealId` |
| PUT | `/api/delivery/deal/:dealId/status` |
| GET | `/api/ai-memory/customer/:customerId/history` |

### Subscriptions / renewals

| Method | Path |
| ------ | ---- |
| GET | `/api/subscriptions/tracker` |
| GET/PUT | `/api/subscriptions/settings` |
| POST | `/api/subscriptions/:id/record-reminder` |
| POST | `/api/subscriptions/:id/mark-renewed` |
| POST | `/api/subscriptions/cancel-pending-reminders` |

### Data Control (super admin)

| Method | Path |
| ------ | ---- |
| GET | `/api/data-control/meta` |
| GET | `/api/data-control/rows?module=...` |
| POST | `/api/data-control/log-view` |
| GET | `/api/data-control/field-history` |
| PATCH | `/api/data-control/cell` |
| POST | `/api/data-control/bulk` |
| POST | `/api/data-control/bulk-patch` |
| POST | `/api/data-control/bulk-import` |

### Executive performance analytics

| Method | Path | Notes |
| ------ | ---- | ----- |
| GET | `/api/analytics/executive-performance` | Query: period / executive filters |

---

## Analytics API (API key)

Read-only JSON API for data analysts (Power BI, Python, scripts). Implemented in `server/analyticsApi.js`.

### Auth

- Header: `X-Api-Key: <token>` (also accepts `Authorization: Bearer <token>`)
- Create/revoke keys as Super Admin at **`/admin/analytics-api`** (plaintext shown **once**)
- Optional env bootstrap: `ANALYTICS_API_KEY` (same header; no UI list entry)
- Invalid/missing key → `401`
- **Read-only** — no writes. Passwords and integration secrets are never returned. Large PDF/data-URL fields on proposals are omitted.

### Endpoints

Base: `/api/analytics/v1`

| Method | Path | Notes |
| ------ | ---- | ----- |
| GET | `/meta` | API version + resource list |
| GET | `/customers` | Customer records |
| GET | `/proposals` | Proposals (heavy PDF blobs stripped) |
| GET | `/deals` | Deals; `includeDeleted=1` for soft-deleted |
| GET | `/payments` | Installments + overdue `summary` |
| GET | `/inventory` | SKUs |
| GET | `/users` | Users **without** `password` |
| GET | `/teams` | Teams |
| GET | `/regions` | Regions |
| GET | `/subscriptions` | Renewal tracker rows |
| GET | `/dashboard` | Aggregate counts/values |

Pagination (list endpoints): `limit` (default `500`, max `2000`), `offset`, optional `updatedSince` (ISO timestamp). Response shape: `{ data, total, limit, offset }` (plus extras on `/payments` and `/dashboard`).

### Example

```bash
curl -H "X-Api-Key: YOUR_KEY" "https://YOUR_HOST/api/analytics/v1/dashboard"
curl -H "X-Api-Key: YOUR_KEY" "https://YOUR_HOST/api/analytics/v1/customers?limit=100&offset=0"
```

Rotate access by **revoking** the key in the admin UI and creating a new one.

---

## End-to-end workflows

### 1. Lead → customer → proposal → deal

```
Create customer (/customers)
    → POST /api/customers
Create proposal (/proposals) draft/shared
    → POST /api/proposals
Submit for approval (status → approval_pending)
Manager approves/rejects
    → triggers proposal_approved / proposal_rejected / proposal_approved_customer_notify
Send to customer (status → sent)
    → triggerAutomation("proposal_sent") → email (n8n) + WhatsApp (WAHA) + optional PDF
Mark won / Create deal
    → POST /api/deals (or with-payment-plan)
    → deal_won / deal_created templates
```

### 2. Estimate & invoice from deal

```
Deals UI → Generate estimate PDF
    → POST /api/estimates (+ estimate_shared automation with estimate_pdf)
Send invoice
    → sendDealInvoiceN8n → n8n buildesk-invoice (+ deal_invoice_sent side effects)
```

### 3. Payments

```
Catalog plan → assign to customer/deal
    → installments generated
Pay installment → confirm (finance/admin)
Overdue / remaining / history reports
Automations: payment_due, payment_received, invoice_overdue
```

### 4. Renewals

```
Payment plan expiry → subscription tracker rows
Reminders (automation + manual)
Mark renewed → updates plan + customer_subscriptions
Triggers: subscription_expiring, subscription_renewal_30d, subscription_expiry_day,
          subscription_overdue, subscription_renewed_confirm
```

### 5. Follow-up / broadcast (server queue)

```
Proposals: filter list → "Send follow-up N"
    → Browser builds PDFs → POST outbound-jobs → upload PDFs → start
Automation → Actions → Broadcast
    → Recipients list → queue without PDF
API worker every ~4s: send email → wait 5 min → WhatsApp → next recipient
Tab can close; API process must stay up
Track/stop on Automation → Actions
```

---

## Proposal lifecycle

### Statuses (`ProposalStatus`)

`draft` → `shared` / `approval_pending` → `approved` → `sent` / `negotiation` → `won` (`deal_created` alias) | `cold` | `rejected`

Also used: `sent`, `shared` as outbound-ish states. Minimum grand total **₹25,000** for outbound statuses (`PROPOSAL_OUTBOUND_STATUSES`).

### Key UI actions (`/proposals`)

| Action | Behavior |
| ------ | -------- |
| New / Edit | `ProposalFormDialog` — line items, setup charges, PDF scope |
| Edit PDF | Cover (sales/post/end-to-end), terms, line copy, live PDF preview |
| Submit / Approve / Reject | Workflow mutations + automation triggers |
| Send / Send via Email | Marks sent + `proposal_sent` automation |
| Share via WhatsApp | PDF share dialog |
| **Send follow-up** (row) | Single customer email + WhatsApp + PDF |
| **Send follow-up N** (top bar) | Queues **all filtered** proposals on server |
| Create deal | From won / approved flows |
| Download PDF | `generateProposalPdf` |

### PDF fields

- `pdfScope`: `sales` | `post` | `end_to_end`
- `pdfCoverHeading`, `termsAndConditions[]`
- Defaults filled when opening Edit PDF if empty (`DEFAULT_TERMS`, `defaultCoverHeadingTextForScope`)

---

## Deal lifecycle

- IDs: `DEAL-YYYY-####` from server sequence.
- Status helpers: Hot / Cold / Active / Pending / Closed/Won / Closed/Lost (`dealStatus.ts`).
- Stages: configurable sales stages (`dealStage.ts`).
- Soft delete keeps audit; hard delete is permanent (super admin).
- Updates/deletes gated by `dealPermissions.ts` + server checks (sales managers often cannot update/delete).

---

## Payments

Two generations coexist:

1. **v2 (current UI)** — `payment_plan_catalog` / deal installments / confirm / overdue / remaining-v2.
2. **Legacy** — older customer payment-plan + payment records APIs kept for existing DBs.

Customer Profile and Payments page primarily use **v2**.

---

## Automation (templates, rules, outbound queues)

### Channels

`whatsapp` | `email` | `sms` | `in_app`

### Triggers

| Trigger | Typical use |
| ------- | ----------- |
| `proposal_sent` | After proposal shared with customer |
| `proposal_follow_up` | Timed / manual follow-ups |
| `proposal_approved` | Internal alert to sales rep |
| `proposal_approved_customer_notify` | Customer WA/email after approval |
| `proposal_rejected` | Rejection notice |
| `deal_created` / `deal_won` / `deal_lost` | Deal events |
| `deal_follow_up` | Next follow-up date reminders |
| `estimate_shared` | Estimate email (+ PDF) |
| `deal_invoice_sent` | Invoice dispatch |
| `payment_due` / `payment_received` / `invoice_overdue` | Collections |
| `subscription_*` | Renewal tracker |
| `executive_open_proposals_reminder` | Executive Performance reminders |

Template variables are listed in `src/types/automation.ts` → `TEMPLATE_VARIABLES`.

### How sends work

- **Email / SMS** → n8n webhook path `buildesk-email` (or `buildesk-estimate` / `buildesk-invoice` for special cases). Multipart field **`proposal_pdf`** / `estimate_pdf` / `invoice_pdf` when attaching PDFs.
- **WhatsApp** → WAHA `sendText` or `/api/send-media` → WAHA `sendFile` (PDF caption = message).
- **In-app** → automation log only (notification-style).
- Master kill switch: `automationSettings.automationsEnabled === false` skips automated sends and rule runners.

### Automation page tabs

1. **Templates** — CRUD, test send, per-template WAHA session override  
2. **Rules** — Local rules engine (`automationRules.ts`) with cooldown  
3. **Logs** — Activity log from API  
4. **Settings** — n8n base, WAHA URL/key/session/from, email from/CC, connection pills  
5. **Actions** (`OutboundJobsPanel`) — Live queues + Broadcast composer  

### Example n8n workflows

| Webhook path | Purpose |
| ------------ | ------- |
| `buildesk-email` | `recipientEmail`, `emailSubject`, `messageBody`, optional `proposal_pdf` |
| `buildesk-estimate` | Estimate share with PDF |
| `buildesk-invoice` | Invoice + optional PDF (deal send path) |
| `buildesk-health` | Connectivity check from Settings |
| `buildesk-whatsapp` | Optional legacy path; app prefers direct WAHA |

**Porting guide (PDF + n8n email for another project):** [`docs/N8N_PDF_EMAIL.md`](docs/N8N_PDF_EMAIL.md) — multipart contract, n8n node recipe, curl samples, code map.

---

## Proposal follow-up & broadcast queues

### Message content (follow-up)

- Email subject: `Follow-up on your Buildesk proposal — {company}`
- Body includes company, ₹ value, creation date; PDF attached.
- WhatsApp uses `*bold*` formatting + PDF as media caption.
- Copy builders: `src/lib/proposalFollowUp.ts`.

### Bulk / filtered follow-up

1. Apply filters on Proposals (date, status, owner, team, region, search).
2. Top-bar **Send follow-up {N}** uses the **full filtered list** (not only current page).
3. Browser prepares each PDF, creates job, uploads PDFs, starts job.
4. Server sends **email → wait 5 minutes → WhatsApp → wait 5 minutes → next proposal**.
5. Closing the browser **does not** stop the queue; **stopping the API process** does (resumes interrupted items on restart when possible).
6. Monitor / Stop on **Automation → Actions**.

### Broadcast

- Automation → Actions → **Broadcast**.
- Recipients: one line per person `Name, email, phone`.
- Same gap timing; no proposal PDF unless you extend the job kind.

### Job statuses

Job: `preparing` → `running` → `completed` | `cancelled`  
Item: `pending` → `sending_email` → `waiting` → `sending_whatsapp` → `sent` | `partial` | `failed` | `skipped` | `cancelled`

---

## Role-based access (RBAC)

Sources: `src/lib/rbac.ts`, `src/lib/dealPermissions.ts`, server-side checks on sensitive deal/data-control routes.

### Roles

`super_admin` | `finance` | `sales_manager` | `sales_rep` | `support` | `delivery_manager`

### Modules

`dashboard`, `proposals`, `deals`, `customers`, `automation`, `delivery`, `users`, `teams`, `regions`, `email_log`, `masters`, `inventory`, `payments`, `data_control_center`, `executive_performance`, `analytics_api`

### Actions (examples)

`view`, `create`, `update`, `delete`, `approve`, `reject`, `send`, `share`, `export`, `request_approval`, `override_final_value`, `admin_override`, `manage_tickets`, `test`

### Scopes

`SELF` | `TEAM` | `REGION` | `ALL` | `NONE` — applied via `getScope` + `visibleWithScope`. Sales **groups** can elevate managers for certain modules (`GROUP_ELEVATED_MODULES`).

| Role | Typical access |
| ---- | -------------- |
| **super_admin** | All modules; deal hard delete; data control; role switcher |
| **finance** | Strong payments/inventory; read-heavy elsewhere |
| **sales_manager** | Team-scoped sales; deal update/delete often restricted |
| **sales_rep** | Self-scoped proposals/customers; inventory view; no payments module |
| **support** | Region views; payments view-only |
| **delivery_manager** | Delivery-focused |

Follow-up send UI: `super_admin` | `sales_manager` | `sales_rep`.

---

## Demo data & credentials

- Seed: `src/lib/seed.ts` (regions, teams, users, customers, proposals, deals, notifications, inventory, automation templates).
- **Super Admin:** `mohit@cravingcode.in` / `buildesk`
- **Sales Rep example:** `vaibhav@cravingcode.in` / `buildesk`
- Pattern: `firstname@cravingcode.in` / `buildesk` until changed in Profile.
- Sidebar **Switch Role** / **Reset Demo**: super admin only (client seed restore).

---

## Android app (Capacitor)

The same React frontend ships inside a Capacitor Android shell. **The website build and run flows are unchanged.**

| Doc | Content |
| --- | ------- |
| [`ANDROID.md`](./ANDROID.md) | Prerequisites, API URL, debug/release APK, Capgo live updates, security notes |
| [`ANDROID_CHECKLIST.md`](./ANDROID_CHECKLIST.md) | Implementation status / non-goals |

Quick start (after Android Studio + SDK):

```bash
npm install
# Set HTTPS API — never localhost for a distributed APK
# PowerShell: $env:VITE_API_BASE_URL="https://api.buildesk.ae"
npm run build:android
npx cap add android   # first time only
npm run android:sync
npm run android:open
```

- Bottom navigation on phones (Home / Customers / Proposals / Deals / More).
- Live UI updates via **Capgo** (`@capgo/capacitor-updater`) — Capgo is a **paid/SaaS** channel; see `ANDROID.md`. Native plugin or permission changes still need a new APK.
- Auth remains the existing `localStorage` session model (documented limitation; no secrets for WAHA/n8n in the APK).

---

## Deployment

### Frontend

```bash
npm run build
```

Serve `dist/` behind Nginx/CDN. Set **`VITE_API_BASE_URL`** at build time to the public API origin (or leave empty for same-origin `/api` reverse proxy).

### API

```bash
node server/index.js
# or
npm run server
```

- Persist `SQLITE_PATH` on a volume.
- Reverse-proxy `/api` and `/ws` (WebSocket upgrade) to Node.
- Keep the API process running for outbound follow-up/broadcast queues.
- Lock down n8n/WAHA (network ACL, API keys); do not expose WAHA publicly without auth.

### Docker

```bash
docker compose up --build -d api
```

Reset DB (destructive):

```bash
rm -f data/app.db
docker compose up --build -d api
```

---

## Editing the code

1. `npm install`
2. `npm run dev:full` (or `server` + `dev`)
3. Change SPA under `src/`, API under `server/`
4. Tests: `npm run test`

---

## License

Private / unlicensed unless otherwise specified.
