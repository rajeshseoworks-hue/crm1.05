# LeadsLMS — Real Estate Lead Management System

## Overview
LeadsLMS is a production-ready CRM designed for real estate lead management. It handles lead tracking, follow-ups, site visit scheduling, and performance reporting across multiple real estate projects. The system supports role-based access for Admins, Managers, and Staff, includes bulk lead import functionality, webhook integrations, WhatsApp messaging templates, and auto-reports. Its primary purpose is to streamline lead management for real estate businesses, improving conversion rates and operational efficiency.

## User Preferences
- Prefer simple, non-technical language in communication.
- Iterative development — ask before making major/destructive changes.
- The app must work in both development (PostgreSQL on Replit) and production (MySQL 8 on Hostinger shared hosting).

---

## Project Structure (pnpm Monorepo)

```
workspace/
├── artifacts/
│   ├── crm/                    # Main CRM web app (Node.js + Express + EJS)
│   ├── api-server/             # Modern TypeScript REST API (Express 5 + Drizzle ORM)
│   └── mockup-sandbox/         # UI design sandbox (React 19 + Vite + Tailwind 4)
├── lib/
│   ├── db/                     # Shared Drizzle ORM schema + Zod types
│   ├── api-spec/               # OpenAPI 3.1 spec + Orval codegen config
│   ├── api-zod/                # Auto-generated Zod schemas (from openapi.yaml)
│   └── api-client-react/       # Auto-generated TanStack Query hooks (from openapi.yaml)
├── pnpm-workspace.yaml
└── replit.md
```

---

## Artifacts

### 1. CRM App (`artifacts/crm`) — Primary Application
- **Preview path:** `/`
- **Port:** Uses `PORT` env var (default 3000)
- **Entry point:** `artifacts/crm/src/index.js`
- **Tech stack:** Node.js 24, Express 4, EJS templates, Bootstrap 5.3, Bootstrap Icons, jQuery (minimal), bcryptjs, express-session, csurf, multer, csv-parse, xlsx
- **Rendering:** Server-side (EJS). Layout at `src/views/layouts/main.ejs`.
- **Database adapter:** `src/db/connection.js` — custom dual-mode adapter that auto-detects environment and translates MySQL-style queries to PostgreSQL syntax (handles `INSERT IGNORE`, date functions, etc.)

**Key Routes:**
| File | Route prefix | Purpose |
|---|---|---|
| `src/routes/auth.js` | `/` | Login, logout, session |
| `src/routes/dashboard.js` | `/dashboard` | Main dashboard (all roles) |
| `src/routes/leads.js` | `/leads` | Full lead CRUD, import, detail |
| `src/routes/users.js` | `/users` | User management (admin/manager) |
| `src/routes/projects.js` | `/projects` | Project management (admin) |
| `src/routes/customFields.js` | `/custom-fields` | Custom field management (admin) |
| `src/routes/statuses.js` | `/statuses` | Lead status management (admin) |
| `src/routes/sources.js` | `/sources` | Lead source management (admin) |
| `src/routes/reports.js` | `/reports` | Performance reports |
| `src/routes/profile.js` | `/profile` | User profile |
| `src/routes/waTemplates.js` | `/wa-templates` | WhatsApp message templates |
| `src/routes/webhooks.js` | `/api/webhook/:source` | External lead intake |
| `src/routes/integrations.js` | `/integrations` | Webhook/integration management |
| `src/routes/leaderboard.js` | `/leaderboard` | Team activity leaderboard with date-range filtering |

**Database Schema (13 tables):**
- `users` — accounts with roles (admin, manager, staff)
- `projects` — real estate projects
- `leads` — core lead records (see extended columns below)
- `lead_sources` — where leads came from
- `lead_statuses` — configurable pipeline statuses with colors
- `lead_custom_fields` — per-project dynamic field definitions
- `lead_custom_field_values` — field values per lead
- `lead_activity_logs` — full audit trail (also drives leaderboard)
- `lead_visits` — site visit scheduling/tracking (stages: Planned / Confirmed / Done / Missed / Cancelled)
- `user_projects` — junction: user ↔ project assignments
- `whatsapp_templates` — per-user WhatsApp message templates
- `lead_staff_tracks` — per-staff independent follow-up track for shared leads
- `lead_call_logs` — one row per call logged (user_id, lead_id, outcome, created_at); drives call count on leaderboard

**Extended `leads` columns (added via runtime migration on startup):**
- `interest_level` ENUM('HOT','WARM','COLD') DEFAULT NULL — shown as coloured badge; settable inline from list/detail/dashboard
- `last_call_time` DATETIME — auto-set when a call is logged
- `last_whatsapp_time` DATETIME — auto-set when WA is logged
- `last_update_time` DATETIME — auto-set on any remark, followup, quick-status, or interest change

**SQL Migration Files:**
- `artifacts/crm/schema.sql` — MySQL version (production on Hostinger)
- `artifacts/crm/schema_pg.sql` — PostgreSQL version (Replit dev)

**Auto-Initialization:** On first startup, `src/index.js` detects an empty DB and seeds: 5 projects, 5 lead sources, 16 users (including admin/manager/staff), 30 sample leads, custom fields, and activity logs.

---

### 2. API Server (`artifacts/api-server`) — Modern API Layer
- **Preview path:** `/api`
- **Port:** Uses `PORT` env var
- **Entry point:** `artifacts/api-server/src/index.ts`
- **Tech stack:** TypeScript, Express 5, Pino (structured logging), Drizzle ORM, Zod
- **Role:** Newer REST API tier intended to augment or replace legacy CRM backend. Uses shared `lib/db` schema and `lib/api-zod` for type-safe validation.

---

### 3. Mockup Sandbox (`artifacts/mockup-sandbox`) — UI Development Environment
- **Preview path:** `/__mockup`
- **Tech stack:** React 19, Vite, Tailwind CSS 4, Radix UI, Lucide Icons, Framer Motion
- **Role:** Isolated environment for prototyping and comparing UI component designs before integrating them into the main app.

---

## Shared Libraries (`lib/`)

| Library | Purpose |
|---|---|
| `lib/db` | Drizzle ORM schema definitions + Zod types shared by api-server and mockup sandbox |
| `lib/api-spec` | `openapi.yaml` — single source of truth for the REST API; Orval config for codegen |
| `lib/api-zod` | Auto-generated Zod validation schemas from openapi.yaml |
| `lib/api-client-react` | Auto-generated TanStack Query hooks for the React frontend |

Run `pnpm run codegen` from root to regenerate `api-zod` and `api-client-react` from the OpenAPI spec.

---

## Features

### Role-Based Access Control (RBAC)
- **Admin:** Full access — manage projects, users, statuses, sources, custom fields, all leads, reports
- **Manager:** Manages their assigned projects and team leads; can see team reports
- **Staff:** Manages only leads assigned to them; personal performance view

### Lead Management
- Full CRUD with status pipeline
- CSV/Excel bulk import (up to 5MB) with smart column detection and error reporting
- CSRF protection on multipart forms via query string
- Custom fields per project (text, select, number, textarea)
- Activity timeline on every lead

### Follow-up Tracking
- `next_followup_date` field on leads
- Dashboard filters: Due Today, Due Tomorrow, Overdue
- Project-level cards showing 5 upcoming follow-ups inline

### WhatsApp Integration
- Per-user message templates with placeholders: `{name}`, `{phone}`, `{project}`, `{status}`, `{assigned_to}`
- Up to 10 templates per user; one set as active/default
- Placeholders auto-filled when clicking WhatsApp button on any lead
- Managed at `/wa-templates`

### Webhooks / Integrations
- Endpoint: `POST /api/webhook/:source`
- Accepts external lead data (e.g. from WhatsApp Business API, Facebook Ads)
- Managed through `/integrations` admin panel

### Multi-Staff Follow-up Tracks
One lead can be shared with multiple staff at the same time without creating duplicate lead records.

**How it works:**
- Admin/manager opens a lead detail page and uses the "Multi-Staff Tracks" panel to select multiple staff members
- Each selected staff gets their own independent track row in `lead_staff_tracks`
- Each staff sees the lead in their panel (it appears as a "Shared Lead" with a blue badge)
- Staff work independently: their status, remark, follow-up date, and visit updates go to their own track (not the master lead)
- The master lead record is untouched — admin/manager always see master data
- Admin sees a "Staff Track Comparison" table on the lead detail page showing all staff tracks side by side (status, last remark, followup date, visit status, first action date)
- Tracks can be removed by admin/manager; all track activity logs are cleaned up

**New DB tables:** `lead_staff_tracks`, `lead_track_logs`

**New routes:**
- `POST /leads/:id/multi-assign` — creates tracks for selected staff
- `POST /leads/:id/track/status` — staff updates their own track's status
- `POST /leads/:id/tracks/:staffId/remove` — admin/manager removes a staff track

### Interest Level Tracking
- Each lead has an `interest_level` column: `HOT`, `WARM`, `COLD`, or NULL
- Displayed as a coloured badge everywhere (HOT = red, WARM = orange, COLD = blue)
- Settable inline via buttons on the lead list, lead detail page, and dashboard follow-up cards
- Filter by interest level on the leads list page
- Route: `POST /leads/:id/interest` — updates column and writes to activity log

### Call & WhatsApp Logging
- Replaces raw `<a href="tel:...">` and `window.open(waUrl(...))` links everywhere with logged equivalents
- **Call logging:** A modal pops up, user selects outcome (Connected / Not Reachable / Call Back Later / Interested / Not Interested / Switched Off / Busy), then dials. Modal has static backdrop — won't close accidentally. Confirm button is disabled until an outcome is chosen.
- **WA logging:** Fires a silent background POST then opens WhatsApp. No blocking modal.
- Routes: `POST /leads/:id/log-call` (writes to `lead_call_logs` + sets `last_call_time`), `POST /leads/:id/log-whatsapp` (sets `last_whatsapp_time`)
- Logging is active in: leads list page, lead detail page, dashboard project cards (desktop + mobile), dashboard "All Due Follow-ups" table (desktop + mobile)
- JS functions: `dashShowCallModal(leadId, mobile)` and `dashLogWa(leadId, mobile, vars)` — defined in `dashboard/index.ejs` inside an IIFE

### Expanded Visit Stages
- `lead_visits.stage` now supports: `Planned`, `Confirmed`, `Done`, `Missed`, `Cancelled`
- Selectable from the visit detail panel

### Last Contact Timestamps
- `last_call_time`, `last_whatsapp_time`, `last_update_time` columns on `leads`
- `last_update_time` is set on: remark added, follow-up changed, quick-status change, interest change

### Leaderboard
- Route: `GET /leaderboard` — accessible to admin, manager, staff
- Counts auto-logged activity (no manual entry): calls, remarks, follow-ups set, visits planned, visits done
- Scoring: all 5 metrics summed to one score; sorted by score then calls
- Date range filtering via URL params:
  - `?preset=today` — just today (default)
  - `?preset=week` — Monday to today
  - `?preset=month` — 1st of month to today
  - `?preset=custom&date_from=YYYY-MM-DD&date_to=YYYY-MM-DD` — custom range
- View: `src/views/leaderboard.ejs` — 4 preset buttons, expandable custom date picker, ranked table with medal icons for top 3, score badge
- Nav link added for all roles

### Reporting
- Dashboard: Per-project cards with status breakdowns + due follow-ups (optimized with grouped aggregation — no N+1 queries)
- My Performance report
- Team Report (manager-level)
- Admin Report (org-wide)

### PWA / Installable App
- `public/manifest.json` — app metadata and icons for install prompt
- `public/sw.js` — service worker caching static assets only (no dynamic CRM data cached)
- `public/offline.html` — offline fallback
- "Install App" button in sidebar when browser supports it
- Apple meta tags for iOS home screen install

---

## External Dependencies

| Category | Package/Tool |
|---|---|
| Runtime | Node.js 24 |
| Web framework (CRM) | Express 4 |
| Web framework (API) | Express 5 |
| Templating | EJS |
| CSS framework | Bootstrap 5.3 + Bootstrap Icons |
| Font | Inter (Google Fonts) |
| DB (dev) | PostgreSQL (Replit built-in) |
| DB (prod) | MySQL 8 (Hostinger) |
| ORM (API server) | Drizzle ORM |
| Authentication | express-session, bcryptjs |
| Security | csurf (CSRF protection) |
| File upload | multer |
| Import parsing | csv-parse, xlsx |
| Logging (API) | Pino |
| Validation | Zod |
| UI (sandbox) | React 19, Tailwind CSS 4, Radix UI, Framer Motion, Lucide Icons |
| API codegen | Orval (OpenAPI → Zod + TanStack Query) |

---

## Workflows

| Workflow | Status | Command |
|---|---|---|
| `artifacts/crm: Real Estate CRM` | Running | `node src/index.js` |
| `artifacts/api-server: API Server` | Running | `tsx src/index.ts` |
| `artifacts/mockup-sandbox: Component Preview Server` | On-demand | `vite` |

---

## Known Architecture Notes

### DB Adapter (critical)
- `src/db/connection.js` — custom dual-mode adapter that auto-detects MySQL (production) or PostgreSQL (dev) and translates queries via `adaptSql()`
- Translations handled: `?` placeholders → `$1, $2…`, `DATE_SUB()`, `DATE()`, `INSERT IGNORE`, `ON DUPLICATE KEY UPDATE` (single and multi-column)
- **Never** use `pg` or `mysql2` directly — always go through `query()` from `src/db/connection.js`
- Boolean columns (`followup_notified`, etc.) must always be `true`/`false`, never `0`/`1`

### CSRF (critical)
- Every EJS view that uses fetch/XHR must read the token from the meta tag — **never** rely on a variable from another script block's scope (IIFE scoping bug)
- Correct pattern: `var csrf = (document.querySelector('meta[name="csrf-token"]') || {}).content || '';`
- For multipart file upload forms, CSRF is passed as a query param because multer reads the body first

### tel: / External Protocol Links (critical)
- `window.location.href = 'tel:...'` and `window.open(...)` **must** be called synchronously inside the user click handler — browsers block them if called inside a `.then()` / Promise callback because it's no longer a direct user gesture
- **Never** use `window.location.href = 'tel:...'` — on mobile this navigates away and reloads the page when the user returns, destroying any open modals
- Correct pattern: create a hidden `<a>` element, click it, then remove it — the phone app opens as an overlay, the page stays intact:
  ```javascript
  var a = document.createElement('a'); a.href = 'tel:' + mobile; a.style.display = 'none'; document.body.appendChild(a); a.click(); document.body.removeChild(a);
  ```
- For call logging the two-step flow is: (1) click "Log & Call" → fires hidden-anchor dial, modal stays open, button becomes "Save Log"; (2) user picks outcome after the call, taps "Save Log" → fires fetch to log, closes modal
- Same hidden-anchor rule applies to any future `mailto:`, `whatsapp:`, `sms:` deep links

### Bootstrap Modals (critical)
- Always create the modal instance with `var m = new bootstrap.Modal(el)` and call `m.hide()` to close it
- **Never** use `bootstrap.Modal.getInstance(el)` — returns null if the modal hasn't been shown yet, causing crashes
- Call modal pattern (used everywhere): `data-bs-backdrop="static"`, no X close button, confirm button starts disabled, enabled only after required field is filled

### Auto-Migration on Startup
- `src/index.js` runs `ALTER TABLE … ADD COLUMN IF NOT EXISTS` statements on every start to add new columns without breaking existing data
- New columns added: `leads.interest_level`, `leads.last_call_time`, `leads.last_whatsapp_time`, `leads.last_update_time`; new table `lead_call_logs`
- `waUrl(mobile, vars)` is a global JS function defined in `src/views/layouts/main.ejs` — safe to call from any view

### General
- The `api-server` uses **Drizzle ORM** against the shared `lib/db` schema for type-safe queries.
- The OpenAPI spec in `lib/api-spec/openapi.yaml` is the **single source of truth** for the REST API. Always update the spec first, then run codegen to regenerate client code.
- Auto-initialization seeds demo data on first run — this only fires when the database is empty.
- CSRF tokens must be passed via query string for multipart file upload forms (multer consumes the body before csurf can read it).
