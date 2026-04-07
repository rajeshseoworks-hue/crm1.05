# LeadsLMS — Real Estate Lead Management System

## What This Project Is

LeadsLMS is a complete, production-ready Real Estate Leads Management CRM. It manages leads across 5 real estate projects with follow-up tracking, site visit scheduling, role-based access control (Admin/Manager/Staff), bulk lead import, and auto-generated performance reports. The branding is **LeadsLMS.com**.

The CRM lives at `artifacts/crm/` inside a pnpm monorepo. It is a **standalone Node.js app** — NOT React, NOT Vite. It uses server-rendered EJS templates with Bootstrap 5.

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Runtime | Node.js 24 (CommonJS) |
| Web Framework | Express 4 |
| Templating | EJS |
| CSS Framework | Bootstrap 5.3 + Bootstrap Icons |
| Font | Inter (Google Fonts) |
| Database (dev) | PostgreSQL (Replit built-in) |
| Database (prod) | MySQL 8 (Hostinger shared hosting) |
| Auth | express-session + bcryptjs |
| CSRF | csurf middleware |
| File Upload | multer |
| Import Parsing | csv-parse, xlsx |
| Password Hashing | bcryptjs (10 salt rounds) |

---

## Project Structure

```
artifacts/crm/
├── public/
│   └── img/
│       └── logo.png              # LeadsLMS brand logo
├── schema.sql                     # MySQL schema (production)
├── schema_pg.sql                  # PostgreSQL schema (dev on Replit)
├── tmp/uploads/                   # Temp dir for CSV/Excel imports
├── .env                           # Environment variables
├── package.json
└── src/
    ├── index.js                   # Entry point — runs schema check + seed + server
    ├── app.js                     # Express app config, middleware, routes
    ├── db/
    │   ├── connection.js          # Dual-database adapter (MySQL ↔ PostgreSQL)
    │   └── seed.js                # Default users, projects, leads, custom fields
    ├── middleware/
    │   └── auth.js                # Role-based access guards
    ├── routes/
    │   ├── auth.js                # Login/logout
    │   ├── dashboard.js           # Dashboard stats
    │   ├── leads.js               # Lead CRUD + import + custom fields API
    │   ├── projects.js            # Project CRUD (admin only)
    │   ├── users.js               # User/team management
    │   ├── reports.js             # Performance reports
    │   ├── customFields.js        # Custom field definitions (admin only)
    │   └── profile.js             # User profile + password change
    └── views/
        ├── layouts/
        │   └── main.ejs           # Master layout (sidebar, topbar, bottom nav)
        ├── partials/
        │   └── statusBadge.ejs    # Reusable status badge component
        ├── auth/
        │   └── login.ejs          # Premium dark login page with logo
        ├── dashboard/
        │   └── index.ejs          # Dashboard with stat cards + project overview
        ├── leads/
        │   ├── index.ejs          # Lead list (desktop table + mobile cards)
        │   ├── form.ejs           # Add/edit lead form
        │   ├── detail.ejs         # Lead detail with timeline + visits
        │   └── import.ejs         # Bulk CSV/Excel import page
        ├── projects/
        │   ├── index.ejs          # Project list
        │   └── form.ejs           # Add/edit project
        ├── users/
        │   ├── index.ejs          # User/team list
        │   └── form.ejs           # Add/edit user
        ├── reports/
        │   ├── admin.ejs          # Admin-level org-wide report
        │   ├── team.ejs           # Manager team performance
        │   └── my-performance.ejs # Individual staff report
        ├── custom-fields/
        │   ├── index.ejs          # Custom field definitions list
        │   └── form.ejs           # Add/edit custom field
        ├── profile/
        │   └── index.ejs          # Profile + change password
        └── error.ejs              # 404/500 error page
```

---

## Database Schema (8 Tables)

### `users`
| Column | Type | Notes |
|--------|------|-------|
| id | SERIAL / AUTO_INCREMENT | Primary key |
| name | VARCHAR(100) | Full name |
| email | VARCHAR(150) | Unique, used for login |
| phone | VARCHAR(20) | Optional |
| password_hash | VARCHAR(255) | bcrypt hash |
| role | ENUM('admin','manager','staff') | Determines access level |
| project_id | INT (FK → projects) | Manager's assigned project |
| manager_id | INT (FK → users) | Staff's manager |
| status | ENUM('active','inactive') | Soft delete |

### `projects`
| Column | Type | Notes |
|--------|------|-------|
| id | SERIAL | Primary key |
| name | VARCHAR(100) | Display name |
| slug | VARCHAR(100) | URL-safe unique identifier |
| manager_id | INT (FK → users) | Assigned manager |
| status | ENUM('active','inactive') | Soft delete |

### `leads`
| Column | Type | Notes |
|--------|------|-------|
| id | SERIAL | Primary key |
| full_name | VARCHAR(150) | Lead's name |
| mobile | VARCHAR(20) | Primary phone |
| alternate_mobile | VARCHAR(20) | Secondary phone |
| project_id | INT (FK → projects) | Which project |
| source | VARCHAR(100) | Lead source (Meta Ads, Website, etc.) |
| assigned_to | INT (FK → users) | Staff member |
| status | VARCHAR(30) | Pipeline status (see below) |
| next_followup_date | DATE | Scheduled follow-up |
| next_followup_time | TIME | Follow-up time |
| last_remark | TEXT | Most recent remark |
| city | VARCHAR(100) | Lead's city |
| budget | VARCHAR(100) | Budget range |

**Lead Statuses (pipeline):**
`New Lead` → `Contacted` → `Interested` → `Not Interested` → `HOT Client` → `Visit Planned` → `Visit Done` → `Booked`

### `lead_sources`
Lookup table: `id`, `name` (e.g., Meta Ads, Website, WhatsApp, Manual, Referral)

### `lead_custom_fields`
Per-project dynamic field definitions: `id`, `project_id`, `field_label`, `field_name`, `field_type` (text/select/number/textarea), `options` (JSON for dropdowns), `sort_order`, `status`

### `lead_custom_field_values`
Stores actual values: `id`, `lead_id`, `field_id`, `value` — unique constraint on (lead_id, field_id)

### `lead_activity_logs`
Audit trail: `id`, `lead_id`, `user_id`, `action`, `description`, `created_at`

### `lead_visits`
Site visit tracking: `id`, `lead_id` (unique), `visit_date`, `visit_time`, `visit_status` (Planned/Done/Cancelled), `visit_owner`, `visited_by`, `visit_feedback`

---

## Dual-Database Adapter

The file `src/db/connection.js` allows writing MySQL-style SQL that auto-adapts to PostgreSQL at runtime.

**How it works:**
- Detects DB type via `DB_CLIENT=pg` env var or presence of `PGHOST`
- `adaptSql()` transforms queries:
  - `?` placeholders → `$1, $2, ...` (PostgreSQL)
  - `INSERT IGNORE` → `ON CONFLICT DO NOTHING`
  - `ON DUPLICATE KEY UPDATE` → `ON CONFLICT ... DO UPDATE`
  - `DATE_SUB()` → PostgreSQL interval math
  - `IF(cond, a, b)` → `CASE WHEN ... THEN ... ELSE ... END`
- `execute()` adds `RETURNING id` to INSERTs for PostgreSQL
- SSL enabled automatically in production (`NODE_ENV=production`)

**Exported functions:** `query(sql, params)`, `queryOne(sql, params)`, `execute(sql, params)`, `getPool()`

---

## Role-Based Access Control

| Feature | Admin | Manager | Staff |
|---------|-------|---------|-------|
| See all leads | Yes | Only their project | Only assigned to them |
| Create/edit leads | Yes (all) | Yes (their project) | Yes (assigned only) |
| Import leads | Yes | Yes (their project) | No |
| Manage users | Yes (all) | View team only | No |
| Manage projects | Yes | No | No |
| Manage custom fields | Yes | No | No |
| Admin reports | Yes | No | No |
| Team reports | Yes | Yes (their staff) | No |
| My Performance | Yes | Yes | Yes |

**Middleware guards** in `src/middleware/auth.js`:
- `requireAuth` — must be logged in
- `requireAdmin` — admin only
- `requireManager` — manager only
- `requireManagerOrAdmin` — manager or admin
- `requireStaff` — staff only

---

## All Routes & Endpoints

### Auth (`/auth`)
| Method | Path | Access | Description |
|--------|------|--------|-------------|
| GET | `/auth/login` | Public | Login page |
| POST | `/auth/login` | Public | Process login |
| POST | `/auth/logout` | All | Logout |

### Dashboard (`/dashboard`)
| Method | Path | Access | Description |
|--------|------|--------|-------------|
| GET | `/dashboard` | All | Main dashboard with stats |

### Leads (`/leads`)
| Method | Path | Access | Description |
|--------|------|--------|-------------|
| GET | `/leads` | All | Lead list with filters |
| GET | `/leads/new` | All | New lead form |
| POST | `/leads` | All | Create lead |
| GET | `/leads/import` | Admin/Manager | Import page |
| GET | `/leads/import/sample` | Admin/Manager | Download sample Excel |
| POST | `/leads/import` | Admin/Manager | Upload CSV/Excel |
| GET | `/leads/custom-fields/:projectId` | All (AJAX) | Get custom fields for project |
| GET | `/leads/:id` | All (scoped) | Lead detail page |
| GET | `/leads/:id/edit` | All (scoped) | Edit lead form |
| PUT | `/leads/:id` | All (scoped) | Update lead |
| POST | `/leads/:id/remark` | All (scoped) | Add remark to timeline |
| POST | `/leads/:id/visit` | All (scoped) | Update visit info |

### Projects (`/projects`)
| Method | Path | Access | Description |
|--------|------|--------|-------------|
| GET | `/projects` | Admin | Project list |
| GET | `/projects/new` | Admin | New project form |
| POST | `/projects` | Admin | Create project |
| GET | `/projects/:id/edit` | Admin | Edit project form |
| PUT | `/projects/:id` | Admin | Update project |
| POST | `/projects/:id/toggle` | Admin | Toggle active/inactive |

### Users (`/users`)
| Method | Path | Access | Description |
|--------|------|--------|-------------|
| GET | `/users` | Admin/Manager | User list |
| GET | `/users/new` | Admin | New user form |
| POST | `/users` | Admin | Create user |
| GET | `/users/:id/edit` | Admin | Edit user form |
| PUT | `/users/:id` | Admin | Update user |
| POST | `/users/:id/toggle` | Admin | Toggle active/inactive |

### Reports (`/reports`)
| Method | Path | Access | Description |
|--------|------|--------|-------------|
| GET | `/reports/my-performance` | All | Individual metrics |
| GET | `/reports/team` | Admin/Manager | Team performance |
| GET | `/reports/admin` | Admin | Org-wide report |

### Custom Fields (`/custom-fields`)
| Method | Path | Access | Description |
|--------|------|--------|-------------|
| GET | `/custom-fields` | Admin | Field definitions |
| GET | `/custom-fields/new` | Admin | New field form |
| POST | `/custom-fields` | Admin | Create field |
| GET | `/custom-fields/:id/edit` | Admin | Edit field form |
| PUT | `/custom-fields/:id` | Admin | Update field |
| POST | `/custom-fields/:id/toggle` | Admin | Toggle active/inactive |

### Profile (`/profile`)
| Method | Path | Access | Description |
|--------|------|--------|-------------|
| GET | `/profile` | All | View profile |
| POST | `/profile/change-password` | All | Change password |

---

## Features in Detail

### 1. Lead Import (CSV/Excel)
- Accessible at `/leads/import` (admin and manager only)
- Accepts `.csv`, `.xlsx`, `.xls` files up to 5MB
- Smart column detection: recognizes `full_name`/`name`, `mobile`/`phone`, `alternate_mobile`/`alt_mobile`, `city`, `budget`, `remark`
- User selects project, source, status, and assignee before upload
- CSRF token passed via query string (not form body) to work with multer multipart parsing
- Reports success count and skipped rows with reasons
- Each imported lead gets an activity log entry
- Sample Excel template downloadable at `/leads/import/sample`

### 2. Dashboard
- **Admin sees**: Total leads, today's follow-ups, overdue follow-ups, HOT clients, bookings, and per-project stat cards
- **Manager sees**: Same stats scoped to their project
- **Staff sees**: Stats for their assigned leads only
- Project overview cards show lead count, follow-ups due, and HOT clients per project

### 3. Lead Detail & Timeline
- Full lead info display with click-to-call and WhatsApp links
- Activity timeline showing all status changes, remarks, and assignments
- Visit scheduling panel (date, time, status, owner, feedback)
- Custom field values displayed dynamically based on project

### 4. Reports
- **My Performance**: Personal metrics — total leads, contacted, interested, HOT, bookings, conversion rate
- **Team Report**: Table of all staff with metrics, filterable by period and specific staff member
- **Admin Report**: Org-wide metrics with project breakdown and staff drill-down

### 5. Mobile UI
- Base font 1rem, 44px touch targets for all buttons/inputs
- Desktop table view (≥992px) with mobile card view (<992px)
- Bottom navigation bar on mobile (Dashboard, Leads, Reports, Profile)
- Slide-out sidebar on mobile with hamburger toggle
- Enlarged stat cards (48px icons, 1.65rem values)
- 2-column grid for project overview on mobile

---

## Default Login Credentials

| Role | Email | Password |
|------|-------|----------|
| Admin | admin@recrm.com | Admin@123 |
| Manager 1 | manager1@recrm.com | Manager@123 |
| Manager 2 | manager2@recrm.com | Manager@123 |
| Manager 3 | manager3@recrm.com | Manager@123 |
| Manager 4 | manager4@recrm.com | Manager@123 |
| Manager 5 | manager5@recrm.com | Manager@123 |
| Staff 1-10 | staff1@recrm.com through staff10@recrm.com | Staff@123 |

---

## Seeded Data

- **5 Projects**: Green Villa 2, Paradise Plaza, Srishti Heights, Farmhouse, Royal Paradise Plots
- **5 Lead Sources**: Meta Ads, Website, WhatsApp, Manual, Referral
- **16 Users**: 1 admin + 5 managers + 10 staff
- **30 Sample Leads**: Distributed across projects and staff
- **Custom Fields**: Per-project fields (e.g., "Villa Type" for Green Villa 2, "Rental Interest" for Paradise Plaza)
- **Activity Logs**: "Lead Created" entry for each seeded lead

---

## Auto-Initialization on Startup

`src/index.js` runs `initDb()` before starting the server:
1. Checks if `users` table exists in `information_schema`
2. If not → runs `schema_pg.sql` to create all tables
3. Checks if any users exist
4. If not → runs `seed.js` to populate default data
5. Then starts Express on the configured port

This ensures the deployed version auto-creates the database on first run.

---

## Environment Variables

| Variable | Purpose | Default |
|----------|---------|---------|
| PORT | Server port | 3000 |
| DB_CLIENT | Database type (`pg` or `mysql`) | Auto-detected |
| DB_HOST | MySQL host | localhost |
| DB_PORT | MySQL port | 3306 |
| DB_NAME | MySQL database | recrm |
| DB_USER | MySQL user | root |
| DB_PASSWORD | MySQL password | (empty) |
| PGHOST | PostgreSQL host | helium |
| PGPORT | PostgreSQL port | 5432 |
| PGDATABASE | PostgreSQL database | heliumdb |
| PGUSER | PostgreSQL user | postgres |
| PGPASSWORD | PostgreSQL password | password |
| NODE_ENV | Environment | development |
| SESSION_SECRET | Session encryption key | (hardcoded fallback) |

---

## Deployment to Hostinger (MySQL)

1. Upload all files from `artifacts/crm/` (excluding `node_modules/`)
2. Create MySQL database and run: `mysql -u username -p database_name < schema.sql`
3. Create `.env` with MySQL credentials:
   ```
   DB_HOST=localhost
   DB_PORT=3306
   DB_NAME=your_db_name
   DB_USER=your_user
   DB_PASSWORD=your_password
   SESSION_SECRET=a-long-random-string
   ```
4. Run `npm install`
5. Run `node src/db/seed.js` (creates default users and data)
6. Start with `node src/index.js` or use PM2: `pm2 start src/index.js --name leadslms`

---

## Deployment on Replit

- Artifact slug: `crm`, port: `22444`
- Workflow: "artifacts/crm: Real Estate CRM"
- Run command: `node /home/runner/workspace/artifacts/crm/src/index.js`
- Database: Replit built-in PostgreSQL (auto-detected via PGHOST)
- SSL: Auto-enabled in production (`NODE_ENV=production`)
- Schema + seed run automatically on first startup

---

## Key Development Patterns

### CSS Classes
- `.desktop-table` — visible on ≥992px (desktop table view)
- `.mobile-lead-card` — visible on <992px (mobile card view)
- `.detail-label` — uppercase, 0.82rem, color #94a3b8 (field labels)
- `.badge-status-*` — color-coded status badges
- `.stat-card` — dashboard statistic cards

### CSRF Handling
- All POST forms include `<input type="hidden" name="_csrf" value="<%= csrfToken %>">`
- Multipart forms (file upload) pass CSRF via query string: `action="/path?_csrf=<%= csrfToken %>"`
- Token generated by csurf middleware, available as `csrfToken` in all templates

### Layout System
- All authenticated pages render via `views/layouts/main.ejs` wrapper
- Layout applied automatically by middleware in `app.js` (wraps `res.render`)
- Login and error pages use their own standalone HTML

### Activity Logging
- Every lead action (create, edit, status change, assignment, remark, visit update) writes to `lead_activity_logs`
- Displayed as a chronological timeline on the lead detail page

---

## Monorepo Context

This CRM is one artifact in a pnpm workspace monorepo. Other artifacts exist but are unrelated:
- `artifacts/api-server` — Generic API server (Express 5, Drizzle ORM) — not part of CRM
- `artifacts/mockup-sandbox` — Vite dev server for canvas component previews — not part of CRM

The CRM is fully self-contained in `artifacts/crm/` with its own `package.json` and dependencies.

---

## Key Commands

```bash
# Start CRM (development)
node artifacts/crm/src/index.js

# Run seed manually
node artifacts/crm/src/db/seed.js

# Install CRM dependencies
pnpm --filter @workspace/crm install

# Full monorepo install
pnpm install
```
