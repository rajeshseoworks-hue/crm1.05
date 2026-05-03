# LeadsLMS v1.0.4 — Hostinger Upload Guide

**Release:** Simplified Team Performance + New Leaderboard Scoring
**Date:** 2026-05-03
**Risk level:** Very Low — display-only changes, **no database changes**

---

## What this update does

- Team Performance dashboard simplified to 5 columns: Fresh / Calls / Follow-ups / Interested / Visits Done
- Leaderboard simplified to 3 metric columns: Calls / Visits / Score
- New scoring formula: **Score = Calls × 1 + Visits Done × 10**
- Top 3 in leaderboard get 🥇🥈🥉 badges
- All counts use the activity timestamp (when the work happened), not the lead creation date
- "My Performance" and Admin Reports staff card use the same 5 simplified metrics

---

## STEP 1 — MANDATORY: Backup the database (phpMyAdmin)

Even though this release does **not** touch the database, take a backup before every release. It takes 30 seconds.

1. Log in to **Hostinger hPanel** → **Databases** → open **phpMyAdmin** for the LeadsLMS database
2. Click your database name in the left sidebar
3. Top menu → **Export**
4. Format: **SQL** → click **Go**
5. Save the `.sql` file as `leadslms-backup-pre-v1.0.4-YYYY-MM-DD.sql`

> **Do NOT skip this step.** Even read-only releases can be rolled back faster with a fresh backup on hand.

---

## STEP 2 — Backup the current app folder (one click)

In Hostinger **File Manager**:
1. Right-click the `LeadsLMS` (or `public_html`) folder containing the app
2. Choose **Compress** → save as `LeadsLMS-backup-pre-v1.0.4.zip`
3. Download the backup zip to your computer (optional but recommended)

---

## STEP 3 — Upload the new build

1. Download `LeadsLMS-v1.0.4.zip` from the chat
2. In **File Manager**, open the LeadsLMS app folder
3. Upload `LeadsLMS-v1.0.4.zip` into the app root
4. Right-click the zip → **Extract** → confirm **Overwrite all existing files**
5. Delete the zip after extraction

> **Safe — never overwritten:**
> - `.env` (your secrets)
> - `uploads/` and `public/uploads/` (lead attachments)
> - `node_modules/` (already installed)
> - `backups/` (your phpMyAdmin backups)
>
> The zip does not contain any of these.

---

## STEP 4 — Restart the Node app

Hostinger panel → **Advanced → Node.js** → click **Restart App** (or **Stop** then **Start**).

That's it. **No `npm install` needed** — no new dependencies were added.
**No database migration needed** — no schema changes.

---

## STEP 5 — Verify

1. Log in as Admin
2. Open **Reports → Team Performance** — confirm 5 columns: Fresh, Calls, Follow-ups, Interested, Visits Done
3. Open **Leaderboard** — confirm 3 metric columns (Calls, Visits, Score) and 🥇🥈🥉 on the top 3 rows
4. Click **Today / This Week / This Month** filters — numbers should update
5. Footer should display **v1.0.4**

---

## Testing checklist (for the owner)

| # | Test | Expected |
|---|---|---|
| 1 | Staff logs 5 calls today | Today's Calls = 5 |
| 2 | Same lead called 3 times | Today's Calls counts all 3 |
| 3 | 2 leads moved to Interested | Interested = 2 |
| 4 | 1 visit marked Done | Visits Done = 1 |
| 5 | 10 calls + 2 visits done | Score = 10 + 20 = **30** |
| 6 | Switch date filter | All numbers update for new range |

---

## Rollback (only if something looks wrong)

1. **File Manager** → upload your `LeadsLMS-backup-pre-v1.0.4.zip`
2. Extract over the current folder, **Overwrite all**
3. Hostinger → Node.js → **Restart App**
4. (Database rollback NOT required — no schema changes were made in v1.0.4. Only restore the SQL backup if you suspect data corruption from another cause.)

---

## What did NOT change

- Database schema — no tables, columns, or indexes modified
- Login, leads list, lead detail, status names, custom fields — untouched
- Facebook Lead Ads + Meta CAPI integrations from v1.0.3 — untouched
- Import flow, duplicate control toggles from v1.0.3 — untouched
- All historical lead data, calls, remarks, visits — preserved exactly

---

## Logic — exactly how each number is computed

**Fresh Leads Assigned**
```sql
SELECT COUNT(*) FROM leads
WHERE assigned_to = <staff>
  AND DATE(created_at) BETWEEN <from> AND <to>
```

**Calls** (every call log entry, repeats included)
```sql
SELECT COUNT(*) FROM lead_call_logs
WHERE user_id = <staff>
  AND DATE(created_at) BETWEEN <from> AND <to>
```

**Follow-ups** (every Follow-up Set action)
```sql
SELECT COUNT(*) FROM lead_activity_logs
WHERE user_id = <staff> AND action = 'Follow-up Set'
  AND DATE(created_at) BETWEEN <from> AND <to>
```

**Interested** (distinct leads moved into an Interested status)
```sql
SELECT COUNT(DISTINCT lead_id) FROM lead_activity_logs
WHERE user_id = <staff> AND action = 'Status Changed'
  AND LOWER(description) LIKE '% → "interested%'
  AND DATE(created_at) BETWEEN <from> AND <to>
```

**Visits Done** (only completed visits — planned NOT counted)
```sql
SELECT COUNT(*) FROM lead_activity_logs
WHERE user_id = <staff> AND action = 'Visit Done'
  AND DATE(created_at) BETWEEN <from> AND <to>
```

**Leaderboard Score**
```
Score = (Calls × 1) + (Visits Done × 10)
```

---

## Assumptions

- The "Interested" status name is literally `Interested` (case-insensitive). If you create a custom status named e.g. `Hot Interest`, those leads will not be counted under Interested. Status names containing "not interested" are correctly excluded.
- "Visit Done" activity is logged automatically when staff marks a visit as completed (no code change to that flow in v1.0.4).
- All calls are logged via the in-app **Log Call** button. Calls made outside the CRM are not counted.
