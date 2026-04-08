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

**Database Schema (11 tables):**
- `users` — accounts with roles (admin, manager, staff)
- `projects` — real estate projects
- `leads` — core lead records
- `lead_sources` — where leads came from
- `lead_statuses` — configurable pipeline statuses with colors
- `lead_custom_fields` — per-project dynamic field definitions
- `lead_custom_field_values` — field values per lead
- `lead_activity_logs` — full audit trail
- `lead_visits` — site visit scheduling/tracking
- `user_projects` — junction: user ↔ project assignments
- `whatsapp_templates` — per-user WhatsApp message templates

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
- The CRM app uses a **custom DB adapter** (`src/db/connection.js`) that makes the same query code work against both MySQL (production) and PostgreSQL (development). This is critical — do not bypass it with direct pg/mysql calls.
- The `api-server` uses **Drizzle ORM** against the shared `lib/db` schema for type-safe queries.
- The OpenAPI spec in `lib/api-spec/openapi.yaml` is the **single source of truth** for the REST API. Always update the spec first, then run codegen to regenerate client code.
- Auto-initialization seeds demo data on first run — this only fires when the database is empty.
- CSRF tokens must be passed via query string for multipart file upload forms (multer consumes the body before csurf can read it).
