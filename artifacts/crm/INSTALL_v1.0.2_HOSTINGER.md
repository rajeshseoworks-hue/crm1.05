# LeadsLMS v1.0.2 — Hostinger Manual Install Guide

> **For users whose live CRM does NOT yet have the System Tools backup panel installed.**
> If you already have System Tools installed, you can use it for backup. Otherwise, follow this manual guide.
>
> **Your live data is never touched by this update.** No schema changes, no migrations, no seed data, no `.env` overwrite, no uploads overwrite.

---

## Summary of v1.0.2

| Item | Value |
|------|-------|
| Version | **1.0.2** |
| Database changes | **None** (no migrations, no new tables) |
| New env variables | **None** |
| New dependencies | **None** |
| Breaking changes | **None** |
| Risk to live data | **None** if you follow the steps below |

**What's new:** Bulk "Create Multi-Staff Tracks" action + mobile portrait bulk-select fix. See `CHANGELOG.md` for full list.

---

## STEP 1 — Manual MySQL Backup via Hostinger phpMyAdmin

**Do this first. Always.**

1. Log in to **hPanel** → **Databases** → **phpMyAdmin** → click **Enter phpMyAdmin** for your CRM database
2. In phpMyAdmin, click your database name in the left sidebar (e.g. `u123456_leadslms`)
3. Click the **Export** tab at the top
4. **Export method:** select **Custom — display all possible options**
5. **Tables:** click **Select All** (make sure every table is ticked)
6. **Output:** select **Save output to a file**
7. **File name template:** change to something like `leadslms_backup_BEFORE_v1.0.2_{date}` so you know which one is which
8. **Format:** **SQL**
9. Scroll down to **Object creation options** — tick:
   - ☑ `Add DROP TABLE / VIEW / PROCEDURE / FUNCTION / EVENT / TRIGGER statement`
   - ☑ `Add CREATE PROCEDURE / FUNCTION / EVENT statement`
   - ☑ `Add IF NOT EXISTS`
10. **Data dump options:** tick:
    - ☑ `Dump contents of each table` (this is your real data)
    - ☑ `INSERT` syntax
    - **Dump TIMESTAMP columns:** UTC
11. Scroll to bottom → click **Export** (or **Go**)
12. A `.sql` file will download — **save it somewhere safe** (Desktop + cloud backup ideally). This is your full database snapshot. **Do not delete this until you have run v1.0.2 in production for at least 3 days without issues.**

---

## STEP 2 — Manual File Backup of Current CRM

In **hPanel → File Manager**:

1. Navigate to your CRM folder (e.g. `/home/u123456/domains/yourdomain.com/public_html/crm` or wherever your app lives)
2. Right-click the folder → **Compress** → choose **ZIP** → name it `leadslms_files_BEFORE_v1.0.2.zip`
3. Wait for it to finish, then **download the zip to your computer**

This is your full file rollback snapshot.

---

## STEP 3 — Upload v1.0.2

1. In **File Manager**, open your CRM folder
2. Click **Upload** → choose `LeadsLMS-v1.0.2.zip`
3. Once uploaded, **right-click the zip → Extract → Extract Here**
4. When prompted **"Overwrite existing files?"** → choose **Overwrite all**

### ⚠️ Files / folders that **MUST NOT** be overwritten

The zip does **not** contain any of these, so they are safe — but **double-check** before extracting:

| Path | Why protected |
|------|---------------|
| `.env` | Contains your DB password and secrets |
| `uploads/` | User-uploaded lead files / attachments |
| `public/uploads/` | Public uploaded assets |
| `backups/` | Local backup history (if any) |
| `node_modules/` | Re-installed by Hostinger automatically |

The release zip is built **without** any of the above (verified). You can confirm by opening the zip locally before uploading — there will be no `.env`, no `uploads/`, and no `backups/`.

---

## STEP 4 — Install Dependencies (if needed)

v1.0.2 has **no new dependencies**, so this step is usually skippable. But if you want to be safe:

1. **hPanel → Advanced → Node.js** → select your CRM app
2. Click **Run NPM Install** (or the equivalent button on your hosting plan)
3. Wait until it finishes ("Installation complete")

---

## STEP 5 — Redeploy (no Node-restart button needed)

Hostinger shared hosting often has no explicit restart button. The app reloads automatically the next time someone hits a URL after files change. To force the reload now:

**Option A — Restart from Node.js panel (preferred if visible):**
1. **hPanel → Advanced → Node.js** → your app → click **Restart application** (or Stop, then Start)

**Option B — Touch trigger (if no restart button):**
1. In **File Manager**, open your CRM root folder
2. Right-click `package.json` → **Edit** → just save again with no changes (this updates the file timestamp and Passenger reloads the app)
3. *Or* create an empty file called `tmp/restart.txt` in the CRM root (Passenger watches this and reloads on touch)

**Option C — Last resort:**
1. **hPanel → Advanced → Node.js** → **Disable**, wait 5 seconds, then **Enable** again

---

## STEP 6 — Verify

1. Open your CRM URL in a browser
2. **Hard refresh** (Ctrl+F5 / Cmd+Shift+R) to clear cached CSS/JS
3. Look at the footer — it should now read **"LeadsLMS v1.0.2"**
4. Log in as Admin

---

## STEP 7 — Testing Checklist

| # | Test | Expected |
|---|------|----------|
| 1 | Filter Status=Not Interested + Project=Green Villa 2 + Assigned=Dev Kumar → tick 5 leads → bulk action **"Create Multi-Staff Tracks"** → click **Choose Staff** → tick **Pratyaaksh** → **Share & Create Tracks** | Toast: "Multi-Staff Tracks: 5 created, 0 already existed (skipped)." Filter still active. |
| 2 | Log out → log in as **Pratyaaksh** → open Leads list | All 5 leads visible. Each shows clean status "New Lead", no Dev Kumar's old remarks, no old activity, no old follow-up dates. |
| 3 | Log back in as Admin → repeat the same bulk share for the same 5 leads + Pratyaaksh | Toast: "Multi-Staff Tracks: 0 created, 5 already existed (skipped)." No duplicates created. |
| 4 | Open CRM on phone in **portrait** mode → open Leads → tick 2 leads | Big blue checkboxes clearly visible at top-left of each card. Bulk bar appears and stays at top while scrolling. |
| 5 | On mobile portrait, choose action **Export CSV** → tap Download CSV | CSV file downloads. |
| 6 | On mobile portrait, choose **Create Multi-Staff Tracks** → tap **Choose Staff** | Modal opens with staff list, search, "Select all visible". Selecting 1 staff and tapping **Share & Create Tracks** completes the bulk action. |
| 7 | As a **Manager**, try to share a lead with a staff who is *not* in your team (use browser dev tools to add a foreign staff ID) | Server rejects with "You can only share leads with staff in your team." No tracks created. |

---

## STEP 8 — Rollback (only if something goes wrong)

### Files rollback
1. Delete the contents of your CRM folder (keep `.env`, `uploads/`, `public/uploads/`)
2. Upload `leadslms_files_BEFORE_v1.0.2.zip` (from Step 2) → Extract → Overwrite

### Database rollback (only if you suspect data damage — **otherwise skip this**)
> v1.0.2 makes **no schema changes** and **no destructive writes**. The only DB writes from v1.0.2 are `INSERT INTO lead_staff_tracks` rows (the new bulk shares). To undo just the new tracks **without restoring the whole DB**, run in phpMyAdmin → SQL tab:
> ```sql
> -- Remove only tracks created by v1.0.2 bulk share since deployment
> DELETE FROM lead_staff_tracks
> WHERE assigned_at >= 'YYYY-MM-DD HH:MM:SS';   -- replace with your deploy timestamp
> ```
> Only do a **full DB restore** if data is genuinely corrupted:
1. **phpMyAdmin** → your database → **Import** tab
2. Click **Choose File** → pick `leadslms_backup_BEFORE_v1.0.2_*.sql` (from Step 1)
3. **Format:** SQL → click **Import**
4. Wait until "Import has been successfully finished"

### Restart the app
- Use any of the Step 5 methods to restart.

---

## Files created in v1.0.2

- `INSTALL_v1.0.2_HOSTINGER.md` (this file)

## Files modified in v1.0.2

- `src/version.js` → bumped to 1.0.2
- `src/routes/leads.js` → added `multi_track` bulk action handler
- `src/views/leads/index.ejs` → added "Create Multi-Staff Tracks" option, modal, JS
- `src/views/layouts/main.ejs` → mobile portrait checkbox CSS + sticky bulk bar
- `CHANGELOG.md` → v1.0.2 entry
