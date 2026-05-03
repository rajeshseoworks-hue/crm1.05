# LeadsLMS Changelog

All notable changes to LeadsLMS are listed here. The latest version is at the top.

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
