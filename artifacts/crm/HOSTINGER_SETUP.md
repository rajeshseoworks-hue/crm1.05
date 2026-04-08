# LeadsLMS — Hostinger Deployment Guide

## What you need
- Hostinger plan with **Node.js** support (Business or Cloud Startup or higher)
- A MySQL database (created in hPanel)
- Your domain or subdomain pointed to Hostinger
- Node.js **18.x or 20.x** (set in hPanel)

---

## Step 1 — Create a MySQL Database

1. Log in to **Hostinger hPanel**
2. Go to **Databases → MySQL Databases**
3. Create a new database, a user, and set a password — note all three down
4. Open **phpMyAdmin** for that database
5. Click the **Import** tab → choose the file `schema.sql` from this package → click **Go**
6. You should see all tables created successfully with a green success message

---

## Step 2 — Upload the Application Files

**Option A — File Manager (easiest)**
1. In hPanel go to **Files → File Manager**
2. Navigate to your domain's folder (e.g. `domains/yourdomain.com/`)
3. Upload the `leadslms_production.zip` file and extract it there
4. You should see a folder like `leadslms/` — this is your app root

**Option B — FTP/SFTP**
Use FileZilla or any SFTP client with your Hostinger credentials to upload and extract all files.

---

## Step 3 — Configure the Node.js Application

1. In hPanel go to **Node.js** (under Websites or Advanced)
2. Click **Create Application** (or manage existing)
3. Set the **Application root** to the folder you uploaded to (e.g. `domains/yourdomain.com/leadslms`)
4. Set the **Application startup file** to `src/index.js`
5. Set **Node.js version** to **20.x** (recommended) or 18.x minimum

---

## Step 4 — Set Environment Variables

In hPanel's Node.js manager, add the following environment variables one by one:

| Key | Value |
|-----|-------|
| `NODE_ENV` | `production` |
| `PORT` | `3000` *(or the port Hostinger assigns)* |
| `APP_URL` | `https://yourdomain.com` |
| `DB_HOST` | `localhost` |
| `DB_PORT` | `3306` |
| `DB_NAME` | *(database name from Step 1)* |
| `DB_USER` | *(database user from Step 1)* |
| `DB_PASSWORD` | *(database password from Step 1)* |
| `SESSION_SECRET` | *(generate at https://generate-secret.vercel.app/64)* |
| `VAPID_PUBLIC_KEY` | *(copy from `.env.example`)* |
| `VAPID_PRIVATE_KEY` | *(copy from `.env.example`)* |
| `VAPID_EMAIL` | `mailto:admin@yourdomain.com` |

> **Important:** `SESSION_SECRET` must be a long random string (64+ characters).
> Generate one here: https://generate-secret.vercel.app/64

> **VAPID keys** are pre-generated and ready to use from `.env.example`. You can use those same values or generate new ones. Keep the VAPID keys consistent — changing them later will break push notification subscriptions for existing users.

---

## Step 5 — Install Dependencies & Start

In hPanel's Node.js manager:
1. Click **Install Dependencies** (runs `npm install` automatically)
2. Click **Restart** or **Start** the application

The app will start and automatically:
- Connect to your MySQL database
- Verify all required tables exist
- Seed the default admin and test accounts

---

## Step 6 — First Login

Open your domain in a browser. You should see the LeadsLMS login page.

**Default admin credentials:**
- Email: `admin@recrm.com`
- Password: `Admin@123`

**⚠️ Change the admin password immediately after first login!**

**Other seeded test accounts:**
- Managers: `manager1@recrm.com` to `manager5@recrm.com` / Password: `Manager@123`
- Staff: `staff1@recrm.com` to `staff10@recrm.com` / Password: `Staff@123`

Delete or reassign these test accounts before going live with real data.

---

## Step 7 — Domain & SSL

1. In hPanel go to **Domains** → ensure your domain points to the Node.js app
2. Enable **Free SSL (Let's Encrypt)** from hPanel → SSL/TLS
3. Make sure `APP_URL` in your environment variables uses `https://` (not `http://`)

---

## Push Notifications (Follow-up Reminders)

LeadsLMS can send browser push notifications to staff reminding them about due follow-ups.

- Works on **Chrome, Edge, Firefox** on desktop and Android
- On **iPhone/iPad**: only works after the user taps **Share → Add to Home Screen** in Safari (iOS PWA requirement)
- Staff will see an **"Enable Reminders"** button in the sidebar — clicking it subscribes their browser
- Notifications fire **1 minute before** a follow-up is due (checked every minute by the server)
- The `VAPID_*` keys must be set correctly (see Step 4) for this to work

---

## Troubleshooting

**App won't start / white screen:**
- Check Node.js error logs in hPanel → Node.js → Logs
- Verify all environment variables in Step 4 are set correctly

**Database connection error:**
- Double-check `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`
- Make sure you imported `schema.sql` in Step 1

**"No tables found" error on startup:**
- Import `schema.sql` into your database using phpMyAdmin (Step 1), then restart the app

**Can't log in:**
- Make sure the app started successfully (check logs)
- Try `admin@recrm.com` / `Admin@123`

**Push notifications not working:**
- Ensure all three `VAPID_*` variables are set in hPanel
- Make sure `APP_URL` is set to your actual `https://` domain
- Chrome/Edge on desktop and Android work best; iOS requires Add to Home Screen

---

## Updating the Application

When you receive a new version:
1. Stop the Node.js app in hPanel
2. Replace the `src/` folder with the new version (keep `node_modules/` and `.env` untouched)
3. Also replace `public/` if it changed
4. Click **Install Dependencies** in hPanel (in case new packages were added)
5. Restart the application

Database schema changes (if any) will be handled automatically on startup via `ALTER TABLE` migrations.
