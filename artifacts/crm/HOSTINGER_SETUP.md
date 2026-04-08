# LeadsLMS — Hostinger Deployment Guide

## What you need
- Hostinger plan with **Node.js** support (Business or higher)
- A MySQL database (created in hPanel)
- Your domain or subdomain pointed to Hostinger

---

## Step 1 — Create a MySQL Database

1. Log in to **Hostinger hPanel**
2. Go to **Databases → MySQL Databases**
3. Create a new database, user, and password — note all three down
4. Open **phpMyAdmin** for that database
5. Click the **Import** tab → choose the file `schema.sql` from this package → click **Go**
6. You should see all tables created successfully

---

## Step 2 — Upload the Application Files

**Option A — File Manager (easiest)**
1. In hPanel go to **Files → File Manager**
2. Navigate to your `public_html` folder (or the folder for your domain/subdomain)
3. Upload the `leadslms.zip` file and extract it there
4. The result should be: `public_html/leadslms/` (or wherever you extracted)

**Option B — FTP/SFTP**
Use FileZilla or any FTP client with your Hostinger FTP credentials to upload all files.

---

## Step 3 — Configure Environment Variables

1. In hPanel go to **Node.js** (under Advanced or Websites section)
2. Find your Node.js application and click **Manage** or **Setup**
3. Set the **Application root** to the folder where you uploaded the files (e.g. `public_html/leadslms`)
4. Set the **Application startup file** to `src/index.js`
5. Set the **Node.js version** to **18.x** or higher (20.x recommended)
6. Add the following **Environment Variables**:

| Key | Value |
|-----|-------|
| `NODE_ENV` | `production` |
| `DB_HOST` | `localhost` |
| `DB_PORT` | `3306` |
| `DB_NAME` | *(your database name from Step 1)* |
| `DB_USER` | *(your database user from Step 1)* |
| `DB_PASSWORD` | *(your database password from Step 1)* |
| `SESSION_SECRET` | *(a long random string — at least 32 characters)* |
| `PORT` | `3000` (or whatever port Hostinger assigns) |

> **Generate a SESSION_SECRET here:** https://generate-secret.vercel.app/64

---

## Step 4 — Install Dependencies & Start

In hPanel's Node.js manager:
1. Click **Install Dependencies** (runs `npm install` automatically)
2. Click **Restart** or **Start** the application

The app will start and automatically:
- Connect to your MySQL database
- Verify all tables exist
- Seed the first admin user

---

## Step 5 — First Login

Open your domain in a browser. You should see the LeadsLMS login page.

**Default admin credentials:**
- Email: `admin@recrm.com`
- Password: `Admin@123`

**⚠️ Change the admin password immediately after first login!**

**Other seeded accounts (for testing):**
- Managers: `manager1@recrm.com` to `manager5@recrm.com` / Password: `Manager@123`
- Staff: `staff1@recrm.com` to `staff10@recrm.com` / Password: `Staff@123`

---

## Step 6 — Domain & SSL

1. In hPanel go to **Domains** → point your domain to the Node.js app
2. Enable **Free SSL (Let's Encrypt)** from hPanel → SSL/TLS

---

## Troubleshooting

**App won't start / database error:**
- Double-check DB_HOST, DB_NAME, DB_USER, DB_PASSWORD in your env variables
- Make sure you imported `schema.sql` in Step 1
- Check the Node.js application error logs in hPanel

**"Session secret not set" error:**
- You must set SESSION_SECRET in your environment variables (production requires it)

**Can't log in after first start:**
- Make sure the seed ran (check Node.js logs in hPanel)
- Try the admin email: `admin@recrm.com` / `Admin@123`

**Slow first load:**
- The first request after deploy may be slow while Node.js warms up — this is normal

---

## Keeping it Updated

When you receive an updated version:
1. Stop the Node.js application in hPanel
2. Replace the `src/` folder and `public/` folder with new versions
3. Run **Install Dependencies** again (in case new packages were added)
4. Restart the application

Database schema changes (if any) will be listed in the update notes and may require running an update SQL file.
