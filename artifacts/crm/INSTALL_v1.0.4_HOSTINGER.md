# LeadsLMS v1.0.4 — Hostinger Upload Guide

**Release:** Simplified Team Performance + New Leaderboard Scoring
**Date:** 2026-05-03
**Risk level:** Very Low — display-only changes, **no database changes**, **no `npm install`** needed

---

## ⚠️ CRITICAL — Where your app actually lives

Your Hostinger account has TWO folders at the root. Make sure you upload to the RIGHT one.

```
/home/u986589791/
│
├── public_html/         ❌ DO NOT TOUCH — this is the reverse-proxy layer
│   ├── .builds/         (Hostinger-managed build configs + logs)
│   └── .htaccess        (proxy rules to the Node app)
│
├── nodejs/              ✅ THIS is your LeadsLMS app — upload here
│   ├── src/             (all routes, views, db helpers)
│   ├── public/          (static assets + uploads)
│   ├── node_modules/    (installed packages — DO NOT delete)
│   ├── tmp/             (temp uploads — DO NOT delete)
│   ├── schema.sql
│   ├── schema_pg.sql
│   ├── stderr.log       (don't worry about this file)
│   └── README.md
│
└── DO_NOT_UPLOAD_HERE   ⚠️ This marker file is here for a reason — never extract zips at root
```

**Golden rule:** every step below happens **inside `/nodejs/`**. Never inside `public_html/`. Never at the account root.

---

## STEP 1 — MANDATORY: Backup the database (phpMyAdmin)

Even though this release does **not** touch the database, take a backup before every release. 30 seconds of insurance.

1. Hostinger **hPanel** → **Databases** → **phpMyAdmin** → open the LeadsLMS database
2. Click your database name in the left sidebar
3. Top menu → **Export** → Format: **SQL** → click **Go**
4. Save the downloaded file as `leadslms-backup-pre-v1.0.4-YYYY-MM-DD.sql`

> Do NOT skip. Even read-only releases benefit from a fresh backup.

---

## STEP 2 — Backup the current `nodejs/` folder

In Hostinger **File Manager**:

1. Navigate to `/home/u986589791/`
2. Right-click the **`nodejs`** folder → **Compress**
3. Name it `nodejs-backup-pre-v1.0.4.zip`
4. Wait for compression to finish, then download the zip to your computer

> If you cannot Compress (folder too large), instead make a copy: right-click → **Copy** → paste in same place → rename copy to `nodejs-backup-pre-v1.0.4`.

---

## STEP 3 — Upload `LeadsLMS-v1.0.4.zip` INTO the `nodejs/` folder

1. Download `LeadsLMS-v1.0.4.zip` from the chat
2. In **File Manager**, **DOUBLE-CLICK INTO the `nodejs/` folder** so the breadcrumb shows `nodejs`
3. Click **Upload** (top-right) → select `LeadsLMS-v1.0.4.zip` → wait for upload
4. Right-click `LeadsLMS-v1.0.4.zip` → **Extract**
5. When asked **"Files already exist — overwrite?"** → click **Yes / Overwrite All**
6. After extraction completes, **delete `LeadsLMS-v1.0.4.zip`** from `nodejs/`

> **The zip will NEVER overwrite these — they are not inside the zip:**
> - `.env` (your Hostinger DB password + secrets)
> - `node_modules/` (already-installed packages)
> - `tmp/` (active temp uploads)
> - `public/uploads/` (lead attachments)
> - `stderr.log`, your `backups/` folder (if any)
>
> So they will sit safely next to the new files.

---

## STEP 4 — Restart the Node.js app

1. Hostinger hPanel → **Advanced** → **Node.js**
2. Find the LeadsLMS app row
3. Click **Restart App** (or **Stop** then **Start**)
4. Wait ~10 seconds

> **No `npm install` needed** for v1.0.4 — no new packages were added.
> **No database migration needed** for v1.0.4 — no schema changes.

If the panel asks for a startup file, it should already be set to `src/index.js` — leave it alone.

---

## STEP 5 — Verify it's live

Open your CRM in a browser:

1. Login as **Admin**
2. Footer should display **v1.0.4** (bottom of every page)
3. Open **Reports → Team Performance** — you should see exactly **5 columns**:
   `Staff | Fresh | Calls | Follow-ups | Interested | Visits Done`
4. Open **Leaderboard** (sidebar) — you should see **3 metric columns**: Calls, Visits, Score
5. Top 3 rows in the leaderboard show **🥇 🥈 🥉** badges
6. Click **Today / This Week / This Month** on either page — numbers should update

If anything looks wrong → jump to **Rollback** at the bottom.

---

## STEP 6 — Quick functional tests (do these AFTER staff have logged some activity)

| # | Action | Expected on Leaderboard / Team Performance |
|---|---|---|
| 1 | Staff logs 5 calls today | Today's **Calls** = 5 |
| 2 | Same lead called 3 times | Today's **Calls** = 3 (every call counts, not unique leads) |
| 3 | 2 leads moved into "Interested" status | **Interested** = 2 |
| 4 | 1 visit marked **Done** | **Visits Done** = 1 |
| 5 | 10 calls + 2 visits done | **Score** = 10 + 20 = **30** |
| 6 | Switch date filter | All numbers update for the new range |

---

## What this release actually changes

**Files updated inside `nodejs/src/`** (these are the only things the zip will overwrite):

| File | What changed |
|---|---|
| `src/routes/reports.js` | New `getStaffMetrics()` — returns 5 simple metrics |
| `src/routes/leaderboard.js` | New scoring formula `Calls × 1 + Visits Done × 10` |
| `src/views/reports/team.ejs` | Reduced to 5 columns |
| `src/views/reports/my-performance.ejs` | Reduced to 5 metric cards |
| `src/views/reports/admin.ejs` | Staff detail card uses 5 simplified metrics |
| `src/views/leaderboard.ejs` | 3 columns + 🥇🥈🥉 medals on top 3 |
| `src/version.js` | Bumped to `1.0.4` |
| `CHANGELOG.md` | Added v1.0.4 entry |
| `INSTALL_v1.0.4_HOSTINGER.md` | This file |

Everything else (leads, login, custom fields, Facebook integration, Meta CAPI, import flow) is **untouched**.

---

## How counts are calculated (for transparency)

| Metric | Calculation |
|---|---|
| **Fresh** | `leads.assigned_to = staff` AND `DATE(created_at) BETWEEN from AND to` |
| **Calls** | Every row in `lead_call_logs` for this staff in date range (repeats included) |
| **Follow-ups** | Every `Follow-up Set` row in `lead_activity_logs` for this staff |
| **Interested** | Distinct leads where staff changed status TO "Interested" (matches `LIKE '% → "Interested%'`, ignores changes FROM Interested and "Not Interested") |
| **Visits Done** | `Visit Done` rows in `lead_activity_logs` (planned visits NOT counted) |
| **Leaderboard Score** | `(Calls × 1) + (Visits Done × 10)` |

All counts use the **activity timestamp** (when the work actually happened), not lead creation date.

---

## ROLLBACK — only if v1.0.4 looks broken

1. Hostinger File Manager → navigate to `/home/u986589791/`
2. Right-click `nodejs-backup-pre-v1.0.4.zip` → **Extract** into the SAME folder (`/home/u986589791/`)
3. When asked to overwrite the `nodejs/` folder → **Yes / Overwrite All**
4. hPanel → Node.js → **Restart App**
5. Footer should now show v1.0.3 again

> **You do NOT need to restore the database** for v1.0.4 rollback — no schema or data changed in this release. Only restore the SQL backup if you have a separate data-loss issue.

---

## Common mistakes to avoid

| ❌ Don't | ✅ Do |
|---|---|
| Upload zip to `/home/u986589791/` (account root) | Upload INTO `nodejs/` folder |
| Upload zip to `public_html/` | Upload INTO `nodejs/` folder |
| Touch the `DO_NOT_UPLOAD_HERE` marker | Leave it where it is |
| Edit `public_html/.htaccess` | Don't touch — it's the proxy config |
| Delete `node_modules/` "to be safe" | Leave it — saves 5+ minutes of install time |
| Delete `.env` | Never — it has your DB password |
| Delete `public/uploads/` or `tmp/` | Never — those are user files |
| Run `npm install` on every release | Only when CHANGELOG explicitly says so. v1.0.4 → not needed |

---

## If something goes wrong

1. Check `nodejs/stderr.log` (newest lines at the bottom) — it shows the Node app's last error
2. Hostinger hPanel → Node.js → **View Logs**
3. Worst case → follow Rollback above. You will be back on v1.0.3 in 60 seconds.
