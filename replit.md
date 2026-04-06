# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Real Estate CRM

A complete, production-ready Real Estate Leads Management CRM built at `artifacts/crm/`. Key details:

- **Stack**: Node.js + Express 4 + EJS (server-rendered) + Bootstrap 5
- **DB (dev)**: PostgreSQL (Replit) — uses `DB_CLIENT=pg` env var
- **DB (prod)**: MySQL (Hostinger) — uses `mysql2` by default
- **Auth**: Session-based (express-session + bcrypt) with CSRF protection (csurf)
- **Roles**: Admin / Manager / Staff with SQL-level scope enforcement
- **Workflow**: "artifacts/crm: Real Estate CRM" runs on port 22444
- **UI**: Mobile-first design with bottom navigation bar, slide-out sidebar, card-based mobile layouts

### CRM Features

- 5 real estate projects (Green Villa 2, Paradise Plaza, Srishti Heights, Farmhouse, Royal Paradise Plots)
- Lead CRUD with full-pipeline status tracking (New Lead → Contacted → Interested → HOT Client → Visit Planned → Visit Done → Booked)
- Per-project custom fields (definitions + values tables)
- Follow-up tracking with date/time and overdue alerts
- Site visit scheduling and tracking
- Activity timeline for every lead action
- Auto-generated performance reports: My Performance, Team Report, Admin Report
- Soft-delete via status toggle for projects and users

### Credentials (after seed)

- Admin: `admin@recrm.com` / `Admin@123`
- Managers: `manager1-5@recrm.com` / `Manager@123`
- Staff: `staff1-10@recrm.com` / `Staff@123`

### Deployment (Hostinger)

1. Upload all files (excluding `node_modules`)
2. `mysql -u root -p < schema.sql`
3. `npm install`
4. Set `.env` with MySQL credentials
5. `npm run seed`
6. `npm start`

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.
