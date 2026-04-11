# LeadsLMS — Troubleshooting Guide

Common problems and how to fix them.

---

## PROBLEM: White Screen / Page Not Loading

**Possible causes:**

1. **App not started** — Go to hPanel → Node.js → click Restart Application
2. **Wrong startup file** — Make sure Application Startup File is set to `src/index.js`
3. **Missing dependencies** — Click "Run NPM Install" in hPanel Node.js section, then Restart
4. **Wrong Node.js version** — Use Node.js 18.x or 20.x (not 16 or lower)

---

## PROBLEM: "Cannot connect to database" Error

This means the app cannot reach your MySQL database.

**Fix:**
1. Check DB_HOST is set to `127.0.0.1` (NOT `localhost`)
2. Check DB_NAME is the FULL name with prefix (e.g., `u123456789_leadslms`)
3. Check DB_USER is the FULL name with prefix
4. Check DB_PASSWORD is correct (re-copy it from hPanel if unsure)
5. Check DB_PORT is `3306`
6. Make sure the database exists in hPanel → Databases

---

## PROBLEM: "Database tables missing" Error

This means schema.sql was not imported.

**Fix:**
1. Go to hPanel → Databases → phpMyAdmin
2. Select your database
3. Click Import → Choose schema.sql → Click Go
4. Restart the Node.js application

---

## PROBLEM: "Missing environment vars" Error

The app tells you which variables are missing in the error message.

**Fix:**
1. Go to hPanel → Node.js → Environment Variables
2. Add the missing variable(s)
3. Required variables: NODE_ENV, DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD, SESSION_SECRET
4. Restart the application

---

## PROBLEM: Login Page Shows But Login Fails

**Possible causes:**

1. **Database is empty** — The app auto-creates the admin user on first start. Restart the app.
2. **Wrong credentials** — Default login is: admin@recrm.com / Admin@123
3. **Session issue** — Make sure SESSION_SECRET is set in environment variables

---

## PROBLEM: "CSRF token" Error When Submitting Forms

**Possible causes:**

1. **Session expired** — Log out and log back in
2. **APP_URL mismatch** — Make sure APP_URL matches your actual domain exactly
3. **Browser cache** — Clear browser cache and try again

---

## PROBLEM: App Works But Then Crashes Later

**Possible causes:**

1. **Memory limit** — Hostinger shared hosting has memory limits. Check hPanel for usage.
2. **Too many connections** — Add `DB_POOL_SIZE=5` to environment variables (reduces DB connections)
3. **Large CSV import** — Try importing smaller files (under 1000 rows at a time)

---

## PROBLEM: Can't Upload CSV/Excel Files

**Possible causes:**

1. **File too large** — Max upload size is 5MB. Split large files.
2. **Wrong format** — Use .csv or .xlsx format only
3. **Missing columns** — CSV must have at least: Name, Mobile, Project columns

---

## PROBLEM: WhatsApp Button Not Working

**This is normal on desktop computers.** WhatsApp buttons open WhatsApp Web or the WhatsApp app.
- On phone: Opens WhatsApp app directly
- On desktop: Opens WhatsApp Web in a new tab

---

## PROBLEM: Push Notifications Not Working

Push notifications are optional. They need VAPID keys.

**Fix (if you want them):**
1. Generate VAPID keys: In any terminal, run:
   `node -e "const wp=require('web-push'); const keys=wp.generateVAPIDKeys(); console.log(keys);"`
2. Add to environment variables:
   - VAPID_PUBLIC_KEY = (the publicKey value)
   - VAPID_PRIVATE_KEY = (the privateKey value)
3. Restart the application

**Or just skip it** — the CRM works perfectly without push notifications.

---

## PROBLEM: "502 Bad Gateway" or "503 Service Unavailable"

This usually means the Node.js app crashed on startup.

**Fix:**
1. Check all environment variables are set correctly
2. Make sure schema.sql was imported
3. Try restarting the application
4. If nothing works, check the error logs in hPanel (if available)

---

## PROBLEM: App Logs Everyone Out Frequently

On Hostinger, sessions are stored in memory. When the app restarts, all sessions are lost.

**This is normal behavior.** Your data is safe — users just need to log in again.

To reduce restarts:
- Don't change environment variables frequently
- Don't upload new files while the app is running

---

## STILL STUCK?

1. Double-check every environment variable spelling
2. Re-import schema.sql
3. Restart the application
4. Clear your browser cache
5. Try a different browser
6. Check if your Hostinger plan supports Node.js
