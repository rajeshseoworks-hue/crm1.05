# LeadsLMS Changelog

All notable changes to LeadsLMS are listed here. The latest version is at the top.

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
