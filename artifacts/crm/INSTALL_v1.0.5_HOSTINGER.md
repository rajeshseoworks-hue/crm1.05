# LeadsLMS v1.0.5 — Hostinger Upload Guide

**Release:** "Remember me" actually works — login persists for 30 days, survives every server restart, and only ends on logout or password change.
**Date:** 2026-05-03
**Risk level:** Low — small code change, **no database changes**, but **`npm install` IS required** this time (one new package).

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
│   ├── tmp/             (temp uploads — DO NOT delete; v1.0.5 also stores sessions here)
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
4. Save the downloaded file as `leadslms-backup-pre-v1.0.5-YYYY-MM-DD.sql`

> Do NOT skip. Even read-only releases benefit from a fresh backup.

---

## STEP 2 — Backup the current `nodejs/` folder

In Hostinger **File Manager**:

1. Navigate to `/home/u986589791/`
2. Right-click the **`nodejs`** folder → **Compress**
3. Name it `nodejs-backup-pre-v1.0.5.zip`
4. Wait for compression to finish, then download the zip to your computer

> If you cannot Compress (folder too large), instead make a copy: right-click → **Copy** → paste in same place → rename copy to `nodejs-backup-pre-v1.0.5`.

---

## STEP 3 — Upload `LeadsLMS-v1.0.5.zip` INTO the `nodejs/` folder

1. Download `LeadsLMS-v1.0.5.zip` from the chat
2. In **File Manager**, **DOUBLE-CLICK INTO the `nodejs/` folder** so the breadcrumb shows `nodejs`
3. Click **Upload** (top-right) → select `LeadsLMS-v1.0.5.zip` → wait for upload
4. Right-click `LeadsLMS-v1.0.5.zip` → **Extract**
5. When asked **"Files already exist — overwrite?"** → click **Yes / Overwrite All**
6. After extraction completes, **delete `LeadsLMS-v1.0.5.zip`** from `nodejs/`

> **The zip will NEVER overwrite these — they are not inside the zip:**
> - `.env` (your Hostinger DB password + secrets)
> - `node_modules/` (already-installed packages)
> - `tmp/` (active temp uploads + your live login sessions)
> - `public/uploads/` (lead attachments)
> - `stderr.log`, your `backups/` folder (if any)

---

## STEP 4 — ⚠️ REQUIRED THIS RELEASE: Install the new package

v1.0.5 adds **one** new dependency: `session-file-store` (the thing that makes login survive restarts).

### Option A — Hostinger Node.js panel (recommended, easiest)

1. Hostinger hPanel → **Advanced** → **Node.js**
2. Find the LeadsLMS app row → click **Manage** (or the app name)
3. Scroll to **"Run NPM Install"** button → click it
4. Wait until the panel shows **"Install complete"** (usually 30–90 seconds)

### Option B — SSH terminal (only if Option A is unavailable)

```bash
cd /home/u986589791/nodejs
npm install --omit=dev
```

> If you see warnings about deprecated packages, that's fine — only **errors** matter.

---

## STEP 5 — Restart the Node.js app

1. Hostinger hPanel → **Advanced** → **Node.js**
2. Find the LeadsLMS app row
3. Click **Restart App** (or **Stop** then **Start**)
4. Wait ~10 seconds

If the panel asks for a startup file, it should already be set to `src/index.js` — leave it alone.

> **One-time effect of this restart:** every currently-logged-in user will need to log in once more (because old in-memory sessions are gone). After that, they'll stay logged in for 30 days even across future restarts.

---

## STEP 6 — Verify it's live

Open your CRM in a browser:

1. Footer should display **v1.0.5** (bottom of every page)
2. Login as **Admin**, tick **Remember me for 30 days**, click **Login**
3. Open the browser developer tools → **Application → Cookies** → check the `sid` cookie:
   - Its **Expires** column should show a date roughly **30 days from today**
4. Close the browser completely. Reopen and visit the CRM — you should land on the dashboard, **not** the login page.
5. (Optional but recommended) From hPanel → Node.js → **Restart App** once more. Refresh the CRM page in your browser. **You should still be logged in.** ← This is the real test of the fix.

If anything looks wrong → jump to **Rollback** at the bottom.

---

## STEP 7 — Test the password-change auto-logout

1. Login as Admin in **Browser A**
2. Login as the same Admin in **Browser B** (or a private window)
3. In Browser A → Settings → change Admin's password and save
4. In Browser B → click any link (e.g. Leads) → you should be **automatically redirected to login** within ~60 seconds

> This means: when you reset a staff member's password, all their old sessions on every device die automatically. No need to ask them to log out manually.

---

## What this release actually changes

**Files updated inside `nodejs/`** (these are the only things the zip will overwrite):

| File | What changed |
|---|---|
| `src/app.js` | Added persistent file session store + rolling expiry + password-change session check |
| `src/routes/auth.js` | Login always issues a 30-day session; tags session with password fingerprint |
| `src/version.js` | Bumped to `1.0.5` |
| `package.json` / `package-lock.json` | Added `session-file-store` dependency |
| `CHANGELOG.md` | Added v1.0.5 entry |
| `INSTALL_v1.0.5_HOSTINGER.md` | This file |

Everything else (leads, reports, leaderboard, custom fields, Facebook integration, Meta CAPI, import flow) is **untouched**.

---

## How the fix works (for transparency)

| Before v1.0.5 | After v1.0.5 |
|---|---|
| Sessions lived in server RAM only | Sessions saved to `nodejs/tmp/sessions/*.json` on disk |
| Every Node restart = everyone logged out | Restart only loses ~1 second of new requests; everyone stays logged in |
| Cookie expired strictly 8h or 30d after login | Cookie refreshes on every request — active users effectively never expire |
| Password change left old sessions valid | Old sessions die on next request anywhere |

The session files in `tmp/sessions/` are tiny (~300 bytes each) and self-clean every hour. Don't manually delete them — that would log everyone out.

---

## ROLLBACK — only if v1.0.5 looks broken

1. Hostinger File Manager → navigate to `/home/u986589791/`
2. Right-click `nodejs-backup-pre-v1.0.5.zip` → **Extract** into the SAME folder (`/home/u986589791/`)
3. When asked to overwrite the `nodejs/` folder → **Yes / Overwrite All**
4. hPanel → Node.js → **Restart App**
5. Footer should now show v1.0.4 again

> **You do NOT need to restore the database** for v1.0.5 rollback — no schema or data changed in this release.

---

## Common mistakes to avoid

| ❌ Don't | ✅ Do |
|---|---|
| Skip the `npm install` step | v1.0.5 NEEDS it — one new package was added |
| Upload zip to `/home/u986589791/` (account root) | Upload INTO `nodejs/` folder |
| Upload zip to `public_html/` | Upload INTO `nodejs/` folder |
| Delete `tmp/sessions/` while app is running | Leave it — that folder IS your active logins |
| Touch the `DO_NOT_UPLOAD_HERE` marker | Leave it where it is |
| Edit `public_html/.htaccess` | Don't touch — it's the proxy config |
| Delete `node_modules/` "to be safe" | Leave it — `npm install` will only add the missing package |
| Delete `.env` | Never — it has your DB password |
| Delete `public/uploads/` | Never — those are lead attachments |

---

## If something goes wrong

1. Check `nodejs/stderr.log` (newest lines at the bottom) — it shows the Node app's last error
2. Hostinger hPanel → Node.js → **View Logs**
3. If you see `Error: Cannot find module 'session-file-store'` → you missed STEP 4. Run npm install and restart.
4. Worst case → follow Rollback above. You'll be back on v1.0.4 in 60 seconds.
