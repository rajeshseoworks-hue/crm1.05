# LeadsLMS v1.0.5 — Hostinger Upload Guide

**Release:** "Remember me" actually works — login persists for 30 days, survives every server restart, and only ends on logout or password change.
**Date:** 2026-05-03
**Risk level:** Low — small code change, **no database changes**.
**For your hosting setup:** Hostinger Managed Node.js (the panel with "Settings and redeploy" button + zip upload). No SSH needed. No File Manager extraction. No `npm install` button needed — your `app.js` will install the new package automatically on first start.

---

## Your panel — what I'm seeing in your screenshots

```
Dashboard tile                       Settings & redeploy page
─────────────────────────            ──────────────────────────
leadslms.in                          Drag & drop / Upload (.zip, .tar.gz, .tgz)
[Settings and redeploy] ←─ click     Build configuration
[All deployments]                      Framework preset: Express ✅ (don't change)
                                       Node version:      20.x    ✅ (don't change)
                                       Root directory:    ./      ✅ (don't change)
                                     Build and output settings
                                       Package manager: npm       ✅ (don't change)
                                       Entry file:      app.js    ✅ (don't change)
                                     Environment Variables
                                       NODE_ENV, PORT, APP_URL, DB_*, VAPID_*, SESSION_SECRET
                                       (all already set — don't touch)
                                     [Save and redeploy] ←─ click after upload
```

**Golden rule:** Do **not** change Build configuration, Package manager, Entry file, or Environment Variables. They are already correct. The only thing you change is the uploaded zip file.

---

## STEP 1 — MANDATORY: Backup the database (phpMyAdmin)

30 seconds of insurance even though this release does not touch the database.

1. hPanel → **Databases** → **phpMyAdmin** → open `u986589791_leadlmsd`
2. Click your database name in the left sidebar
3. Top menu → **Export** → Format: **SQL** → click **Go**
4. Save the file as `leadslms-backup-pre-v1.0.5.sql`

> Do NOT skip. Even read-only releases benefit from a fresh backup.

---

## STEP 2 — Confirm your current deployment is your rollback point

1. Hostinger dashboard → **leadslms.in** → click **All deployments** (purple button on the "Last deployment" card)
2. You will see your current zip listed (e.g. `FinalVersion-0.1.zip` or your latest)
3. **Leave it alone.** That's your one-click rollback if v1.0.5 misbehaves.

---

## STEP 3 — Upload the v1.0.5 zip and redeploy

1. Hostinger dashboard → **leadslms.in** → click **Settings and redeploy** (top-right gear button)
2. At the **top of the page** you'll see a dashed box: *"Drag & drop or upload supported files: .zip, .tar.gz, .tgz"*
3. Click the purple **Upload** button → select **`LeadsLMS-v1.0.5.zip`** from your computer
4. Wait until the upload bar reaches 100%
5. **Do NOT change** Build configuration, Package manager (npm), Entry file (`app.js`), or any Environment Variable. Just leave them as-is.
6. Scroll all the way to the bottom → click **Save and redeploy**

Hostinger will now:
- Extract your zip into the app folder
- Restart the Node app
- Your app's `app.js` will detect that `session-file-store` is missing and **automatically run `npm install`** for you (you'll see "Installing / updating dependencies..." in the logs)
- Once install finishes, the CRM starts up

This whole process takes about **2–4 minutes** the first time (because of the dependency install). Subsequent restarts will be instant.

---

## STEP 4 — Watch the deployment finish

1. After clicking **Save and redeploy**, you go back to the dashboard
2. The "Last deployment" card will show **State: In progress** with a spinner
3. Wait until it shows **State: Completed** (green tick)
4. If you click the **Logs: collected** link, the very first lines should look like:
   ```
   ╔══════════════════════════════════════════════════════════╗
   ║       Installing / updating dependencies...             ║
   ║       Trigger: missing package "session-file-store    " ║
   ╚══════════════════════════════════════════════════════════╝
   ...
   added 1 package
   ╔══════════════════════════════════════════════════════════╗
   ║                 LeadsLMS — Starting Up                  ║
   ╚══════════════════════════════════════════════════════════╝
   ```
   That confirms the new package was installed and the app started cleanly.

---

## STEP 5 — Verify v1.0.5 is live

1. Open https://leadslms.in/auth/login in your browser
2. Footer should display **v1.0.5** (bottom of every page)
3. Tick **Remember me for 30 days**, log in as admin
4. Open browser developer tools → **Application → Cookies → leadslms.in**
   - Find the `sid` cookie → its **Expires** column should show ~30 days from today
5. Close the browser **completely** → reopen → visit https://leadslms.in → you should land on the dashboard, **not** the login page

### The real test of the fix
6. Hostinger dashboard → click the **Restart** dropdown next to the green "Running" badge → confirm
7. Wait ~10 seconds, then **refresh the CRM tab in your browser**
8. **You should still be logged in.** Before v1.0.5, this restart would have logged everyone out instantly. That bug is now gone.

---

## STEP 6 — (Optional but recommended) Test password-change auto-logout

1. Login as Admin in **Browser A** (e.g. Chrome)
2. Login as the same Admin in **Browser B** (e.g. Firefox or a private window)
3. In Browser A → Settings → change Admin's password and save
4. In Browser B → click any link → you should be **automatically redirected to login** within ~60 seconds

This means: when you reset a staff member's password, all their old sessions on every device die automatically. No need to ask them to log out manually anywhere.

---

## ROLLBACK — if v1.0.5 looks broken

This is the easiest part of using your managed panel:

1. Hostinger dashboard → **leadslms.in** → **All deployments**
2. Find your previous working zip (e.g. `FinalVersion-0.1.zip` or `LeadsLMS-v1.0.4.zip`)
3. Click **Redeploy this version** (or the three-dot menu → Redeploy)
4. Wait 90 seconds for State: Completed
5. Footer will show v1.0.4 again
6. **You do NOT need to restore the database** — no schema or data changed in this release.

---

## What this release changes

| File inside the zip | What changed |
|---|---|
| `app.js` (root) | Smarter dependency check — auto-installs any new package on first restart |
| `src/app.js` | Persistent file-based session store + rolling expiry + password-change session check |
| `src/routes/auth.js` | Login issues a 30-day session; tags it with a password fingerprint |
| `src/version.js` | Bumped to `1.0.5` |
| `package.json` / `package-lock.json` | Added `session-file-store` dependency |
| `CHANGELOG.md` | Added v1.0.5 entry |
| `INSTALL_v1.0.5_HOSTINGER.md` | This file |

Everything else (leads, reports, leaderboard, custom fields, Facebook integration, Meta CAPI, import flow) is **untouched**.

The zip never overwrites these (they are not inside it):
- `node_modules/` (already installed packages — Hostinger keeps them)
- `tmp/` (active temp uploads + the new sessions folder)
- `public/uploads/` (lead attachments)
- Your environment variables (those live in the panel, not in the zip)

---

## How the fix works (for transparency)

| Before v1.0.5 | After v1.0.5 |
|---|---|
| Sessions lived in server RAM only | Sessions saved to `tmp/sessions/*.json` on disk |
| Every Node restart = everyone logged out | Restart only loses ~1 second of new requests; everyone stays logged in |
| Cookie expired strictly 8h or 30d after login | Cookie refreshes on every request — active users effectively never expire |
| Password change left old sessions valid | Old sessions die on next request anywhere |

---

## Common mistakes to avoid

| ❌ Don't | ✅ Do |
|---|---|
| Change "Entry file" away from `app.js` | Leave it as `app.js` — the zip's `app.js` is the bootstrap |
| Change "Framework preset" or "Node version" | Leave them at Express / 20.x |
| Edit any Environment Variable on this upload | Leave them all as-is — none change in v1.0.5 |
| Delete or modify the previous deployment | Keep it — that's your rollback |
| Try to use SSH or File Manager | Not needed for this hosting type |
| Re-upload the zip if "Save and redeploy" looks slow | Wait 4 minutes — first start installs the new package |

---

## If something goes wrong

1. Click **Logs: collected** on the dashboard "Last deployment" card
2. Look for the line starting with `Error:` or `Cannot find module`
3. If you see `Cannot find module 'session-file-store'` → click **Restart** once. Our `app.js` bootstrap will install it on the second start.
4. If it still fails after a second restart → use the Rollback steps above. You'll be back on v1.0.4 in 90 seconds, and you can send me the log lines so I can fix and ship v1.0.6.
