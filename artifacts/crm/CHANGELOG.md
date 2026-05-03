# LeadsLMS Changelog

All notable changes to LeadsLMS are listed here. The latest version is at the top.

---

## v1.0.5 — 2026-05-03

**"Remember me" actually works now. Login lasts until you log out or change your password.**

### The bug
Even with **Remember me for 30 days** ticked, users were getting kicked out within hours.

### Root cause
The app stored login sessions in the server's **memory** (the default for express-session). Every time the Hostinger Node app restarted — which happens automatically on idle timeouts, redeploys, and memory cycling — the entire session list was wiped. Your browser's "Remember me" cookie was still valid, but the server no longer recognised it, so it treated you as a stranger and sent you back to login.

### Fix
- **Persistent file-based session store.** Sessions are now saved to disk in `tmp/sessions/`. They survive every Node restart on Hostinger.
- **Rolling expiry.** The 30-day clock now refreshes on every request, so an active user effectively never gets logged out.
- **30 days for everyone.** Whether you tick "Remember me" or not, your session lasts 30 days. The checkbox is kept for clarity but no longer changes behaviour.
- **Password-change auto-logout.** When an admin or the user themselves changes a password, every active session for that user is killed on the next request — anywhere, on any device. No need to log everyone out manually.

### Upgrade notes
- This release adds **one new dependency**: `session-file-store`. The install guide tells you exactly when to run `npm install`.
- A new folder `tmp/sessions/` will be auto-created the first time the app starts. Do not delete it while the app is running — that would log everyone out.
- No database changes. No `.env` changes.

---

## v1.0.4 — 2026-05-03

**Simplified Team Performance + new Leaderboard scoring.**

Sales decisions are now action-driven. Removed clutter, kept only metrics that show real productivity.

### Changed — Team Performance (`/reports/team`)
Columns reduced to 5:
- **Fresh** — leads assigned to staff in selected date range (lead created_at)
- **Calls** — every entry in `lead_call_logs` (repeats count)
- **Follow-ups** — every `Follow-up Set` activity (repeats count)
- **Interested** — distinct leads moved into an Interested status by this staff
- **Visits Done** — completed visits only (`Visit Done` activity); planned visits excluded

Removed: NR/SO/NP/Busy, Not Interested, Visit Planned, Old Follow-ups, status-by-status breakdown columns, Acted On.

### Changed — Leaderboard (`/leaderboard`)
Columns reduced to 3 metric columns:
- **Calls** (blue)
- **Visits Done** (green)
- **Score** (highlighted badge)

**New scoring formula:**
```
Score = (Calls × 1) + (Visits Done × 10)
```
Sorted by highest score. Top 3 get 🥇🥈🥉 badges.

Removed columns: Remarks, Follow-ups, Visits Planned.

### Changed — My Performance (`/reports/my-performance`)
Same 5 simplified metrics as Team Performance.

### Changed — Admin Reports (`/reports/admin`)
"Staff Performance" detail card now shows the same 5 simplified metrics. Project-wise summary (with status breakdown) is unchanged.

### Backend
- `getStaffMetrics()` in `src/routes/reports.js` rewritten — single function, 5 metrics, all activity-timestamp based
- `src/routes/leaderboard.js` rewritten — only two SQL queries (calls + Visit Done), score computed in JS
- **No schema changes**, **no destructive DB operations**, **no new tables**, **no data migration required**

### How counts are detected
| Metric | Source |
|---|---|
| Fresh | `leads.assigned_to = staff` AND `DATE(leads.created_at) BETWEEN from AND to` |
| Calls | `lead_call_logs` rows where `user_id = staff` in date range |
| Follow-ups | `lead_activity_logs` where `action='Follow-up Set'` |
| Interested | distinct `lead_id` in `lead_activity_logs` where `action='Status Changed'` AND `description LIKE '% → "Interested%'` |
| Visits Done | `lead_activity_logs` where `action='Visit Done'` |

### Files Modified
- `src/routes/reports.js`
- `src/routes/leaderboard.js`
- `src/views/reports/team.ejs`
- `src/views/reports/my-performance.ejs`
- `src/views/reports/admin.ejs`
- `src/views/leaderboard.ejs`
- `src/version.js`
- `CHANGELOG.md`

---

## v1.0.3 — 2026-05-03

**Import duplicate control + Facebook Lead Ads (real Meta protocol) + Meta Conversions API.**

### New — Import Leads
- **"Import duplicate leads also" toggle** on the Import Leads page (default OFF)
  - OFF: rows whose mobile already exists in the same project are skipped (fallback: email if no mobile). Project-wise duplicate check.
  - ON: every valid row is imported regardless of duplicates
- **"Update existing duplicate lead instead of creating new" toggle** (only visible when duplicates are skipped, default OFF)
  - When ON, only safe fields (source, assigned-to) are updated. Existing remarks, status, follow-ups and activity history are **never** overwritten.
- Import summary now shows: **Imported / Duplicates skipped / Duplicates updated / Invalid / Failed / Total rows**
- Every import job is recorded in the new `import_logs` table for audit

### New — Facebook Lead Ads (full Meta protocol)
- Super Admin panel at **Settings → Facebook Leads** (`/admin/facebook`)
  - Stores Meta App ID, App Secret, Page Access Token, Verify Token
  - Auto-generated Webhook Callback URL with copy button
  - **Test Token** button validates token via Graph `debug_token` endpoint and shows expiry
  - App Secret and Page Access Token are masked after save
- **Page & Form Mappings** page — map each Facebook Lead Form to:
  - CRM Project, Lead Source, Default Status, Default Assigned Staff, Manager, Campaign Tag
  - Per-mapping Duplicate Action (skip / import)
  - Optional **round-robin** assignment (JSON array of staff IDs)
  - Optional **Field Map** JSON (Facebook field name ↔ CRM field). Unknown FB fields are saved into the lead remark so no data is lost.
- **Webhook receiver** — `GET /api/webhook/facebook` for verification, `POST /api/webhook/facebook` for live leadgen events
  - Validates `hub.verify_token` on GET
  - Validates `X-Hub-Signature-256` HMAC on POST (when App Secret is set)
  - Fetches full lead details from Graph API v19 using the `leadgen_id`
  - Stores raw webhook payload + fetched Graph payload for every event
- **Integration Logs** page — full audit (page/form/leadgen IDs, CRM Lead ID, status badge, error message, "View" raw payload, "Retry" button on failed events)
- **Manual Test Tool** — paste a `leadgen_id` and click "Fetch & Import Test Lead" to validate end-to-end
- Only Super Admin can access Facebook integration settings

### New — Meta Conversions API (CAPI)
- Super Admin panel at **Settings → Meta CAPI** (`/admin/capi`)
  - Pixel ID, CAPI Access Token, Test Event Code, Default Event Source URL
  - Enable / Disable toggle
  - **Send Test Event** button (uses Test Event Code so events appear in Meta Events Manager → Test Events without affecting reporting)
- Events sent automatically:
  - `Lead` — when a lead is created from Facebook webhook, manual Add Lead, CSV import, or any external API webhook source
  - `InterestedLead` — when a lead's status is changed to anything containing "Interested"
  - `VisitPlanned` — when the visit endpoint is used and the resulting status is Visit Planned
- All user data (phone, email, first name, last name, city) is **normalised and SHA256-hashed** before being sent
- Each event includes a unique `event_id` (deduplicates against browser pixel)
- **CAPI Logs** page — event name, lead, pixel, source, HTTP code, response body, error message, event ID

### Database
- New tables (all CREATE IF NOT EXISTS, safe to re-run): `app_settings`, `facebook_form_mappings`, `facebook_integration_logs`, `meta_capi_logs`, `import_logs`
- **No destructive changes.** No existing tables/columns are altered. No data is reset.
- New migration: `migrations/20260503_02_v103_facebook_capi_import.sql`

### Security
- All Facebook + CAPI credentials stored in DB (not .env), masked in UI after save
- Verify Token validated on every GET callback
- HMAC SHA256 webhook signature validated on POST when App Secret is configured
- All admin routes require admin role (`requireAdmin`)
- Phone/email/name/city SHA256-hashed before any CAPI request leaves the server

### Backward compatibility
- Existing `integrations` table and generic `/api/webhook/:source` endpoint are unchanged — 99acres / MagicBricks / Housing / WhatsApp integrations still work exactly as before
- Old import flow without checkboxes still functions identically (default OFF = same skipping behaviour as the old code, but with a clearer summary)

---

## v1.0.2 — 2026-05-03

**Bulk Multi-Staff Tracks + mobile portrait bulk-select fix.**

### New
- **Bulk Multi-Staff Tracks** — share many leads at once with one or more staff in two clicks
  - Tick leads in the list → bulk action **"Create Multi-Staff Tracks"** → choose staff → **Share & Create Tracks**
  - Each (lead × staff) pair becomes an **independent fresh track** — new staff start clean: no old remarks, no old follow-up history, no old activity timeline visible to them
  - Original primary owner of the lead is **never changed**
  - Duplicate-safe: if the lead is already shared with that staff, it is skipped
  - Result toast shows: created / skipped / failed counts
  - Staff search box and "Select all visible" inside the modal
- **Mobile portrait bulk-select** — large, tappable checkbox at top-left of every lead card; bulk action bar now sticks at the top of the screen on mobile so it never gets lost while scrolling

### Fixed
- Mobile portrait view: bulk checkbox was nearly invisible/un-tappable — now `1.35rem` square with primary-blue border and clearly visible at top-left of every card
- All bulk actions (Assign, Status, Export CSV, Multi-Staff Tracks, Delete) now usable from mobile portrait without rotating the phone

### Permissions
- Bulk Multi-Staff Tracks honours existing role rules:
  - **Admin** — share any leads with any active staff/manager
  - **Manager** — only with staff in their team; only leads in their scope
  - **Staff** — bulk actions remain disabled (no change)
- Lead IDs and staff IDs are re-validated on the server; spoofing IDs in the form does not bypass scope

### Database
- **No schema changes.** Reuses the existing `lead_staff_tracks` table that already powers single-lead Multi-Staff Tracks
- **No migrations to run** for this version

---

## v1.0.1 — 2026-05-03

**Lead list improvements: CSV export and filter persistence.**

### New
- **Export Selected Leads to CSV** — pick leads, choose "Export CSV" in bulk actions, click Download
- **Export Filtered Leads to CSV** — new green button in the Filter panel, exports every lead matching active filters (not just current page)
- CSV file name format: `leadslms_selected_leads_YYYY-MM-DD_HH-mm.csv` (or `_filtered_`)
- CSV columns: Lead ID, Name, Mobile, Email, Project, Source, Assigned To, Manager, Status, Interest, Follow-up Date, Last Remark, Created Date, Last Updated Date
- Toast-style success message that auto-dismisses after 3.5 seconds

### Fixed
- **Filters now stay active after lead update** (remark, follow-up, assign, bulk action) — no more re-filtering after every call
- Bulk actions now redirect back to the same filtered view instead of resetting to "All Leads"

### Security
- CSV export enforces full role-based access on the server: Admin → all, Manager → team-only, Staff → own/tracked leads
- Selected-IDs are re-checked against authorized scope before export
- Export capped at 10,000 rows per request

---

## v1.0.0 — 2026-05-03

**First official version with the new safety system.**

### New
- **System Tools page** for the Admin (under sidebar → "System Tools")
  - One-click database backup
  - Backup history (with download / delete)
  - Database restore from a backup file
  - Run pending database migrations
  - Shows current version, DB status, last backup, pending migrations
- **Database migration system** — future updates apply automatically and only once
- **Auto-backup before restore** — protects you from accidents
- **Version number shown in footer** of every page
- **Documentation** — `UPDATE_GUIDE.md`, `BACKUP_RESTORE_GUIDE.md`, `ROLLBACK_GUIDE.md`, `DEPLOYMENT_SAFETY_CHECKLIST.md`

### Fixed
- Custom field import now maps correctly (was duplicating values)
- Mobile dashboard icons and text are larger and easier to read
- Pagination on lead list (page 2+ no longer shows empty)
- Browser caching no longer restores old import mappings
