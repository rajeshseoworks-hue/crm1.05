# LeadsLMS — Hostinger Deployment Guide

This guide will walk you through deploying your CRM on Hostinger.
Written for complete beginners — no coding knowledge required.

---

## PRE-DEPLOY CHECKLIST

Before starting, make sure you have:

- [ ] A Hostinger hosting plan that supports Node.js
- [ ] A domain or subdomain ready (example: crm.yourdomain.com)
- [ ] The `leadslms-hostinger.zip` file downloaded from Replit
- [ ] About 20 minutes of free time

---

## STEP 1: Create Your MySQL Database

1. Log in to Hostinger hPanel (https://hpanel.hostinger.com)
2. Click **Databases** in the left sidebar
3. Click **MySQL Databases**
4. Fill in:
   - Database name: choose any name (example: `leadslms`)
   - Username: choose any name (example: `leadslms_user`)
   - Password: click **Generate** to create a strong password
5. Click **Create**
6. **IMPORTANT: Write down these 3 values** — you will need them later:
   - Database name (full name shown, like `u123456789_leadslms`)
   - Username (full name shown, like `u123456789_leadslms_user`)
   - Password

---

## STEP 2: Import the Database Schema

1. In hPanel, go to **Databases** → **phpMyAdmin**
2. Click **Enter phpMyAdmin** next to the database you just created
3. In phpMyAdmin, click the **Import** tab at the top
4. Click **Choose File** and select `schema.sql` from the downloaded package
5. Scroll down and click **Go**
6. Wait for the green success message — you should see "Import has been successfully finished"

If you see any errors, see TROUBLESHOOTING.md.

---

## STEP 3: Upload Your App Files

### Option A: Upload via File Manager (Easiest)

1. In hPanel, go to **Files** → **File Manager**
2. Navigate to `public_html` folder (or the folder for your subdomain)
3. Look for a folder like `domains/crm.yourdomain.com/public_html` if using a subdomain
4. **Delete** any existing files in that folder (index.html etc.)
5. Click **Upload** in the top toolbar
6. Upload the `leadslms-hostinger.zip` file
7. After upload completes, **right-click** the ZIP file → click **Extract**
8. Choose to extract to the current directory
9. After extraction, you should see: `package.json`, `src/` folder, `public/` folder, etc.
10. You can delete the ZIP file now (right-click → Delete)

### Option B: Upload via Git (Advanced)

If Hostinger offers Git deployment for your plan:
1. Push the contents to a Git repo
2. Connect the repo in hPanel → Git
3. Deploy from the repo

---

## STEP 4: Set Up Node.js Application

1. In hPanel, go to **Website** → **Node.js** (or look for "Node.js" in the sidebar)
2. Click **Create Application** or **Add Application**
3. Fill in:
   - **Node.js Version**: Choose `18.x` or `20.x` (whichever is available)
   - **Application Root**: The folder where you uploaded files (e.g., `public_html`)
   - **Application Startup File**: `src/index.js`
   - **Entry Point** (if asked): `src/index.js`
4. Click **Create** or **Save**

---

## STEP 5: Set Environment Variables

1. In the Node.js section of hPanel, look for **Environment Variables** or **.env**
2. Add these variables one by one:

| Variable | Value | Notes |
|----------|-------|-------|
| `NODE_ENV` | `production` | Always use this exact value |
| `DB_HOST` | `127.0.0.1` | Always use this exact value, NOT "localhost" |
| `DB_PORT` | `3306` | Always use this exact value |
| `DB_NAME` | (your database name) | The FULL name from Step 1 (e.g., `u123456789_leadslms`) |
| `DB_USER` | (your database user) | The FULL name from Step 1 (e.g., `u123456789_leadslms_user`) |
| `DB_PASSWORD` | (your database password) | The password from Step 1 |
| `SESSION_SECRET` | (any random text) | Type any random long text, like: `MySecretKey2024ABCxyz!@#456` |
| `APP_URL` | `https://crm.yourdomain.com` | Your actual domain, no trailing slash |

**CRITICAL: DB_HOST must be `127.0.0.1` — NOT `localhost`**
On Hostinger, "localhost" resolves to IPv6 which MySQL rejects. Using 127.0.0.1 forces IPv4 which works.

---

## STEP 6: Install Dependencies and Start

1. In hPanel Node.js section, click **Run NPM Install** (or similar button)
2. Wait for it to finish (usually 30-60 seconds)
3. Click **Start Application** or **Restart Application**
4. Wait 10-15 seconds for the app to boot up

---

## STEP 7: Test Your App

1. Open your domain in a browser: `https://crm.yourdomain.com`
2. You should see the login page
3. Login with the default admin account:
   - Email: `admin@recrm.com`
   - Password: `Admin@123`
4. After login, you should see the dashboard

---

## POST-DEPLOY CHECKLIST

After deployment, verify everything works:

- [ ] Login page loads at your domain
- [ ] Can log in with admin@recrm.com / Admin@123
- [ ] Dashboard shows (even if empty)
- [ ] Can navigate to Leads page
- [ ] Can create a new lead
- [ ] Can log out and log back in
- [ ] Sessions persist (don't get logged out randomly)

---

## FIRST THINGS TO DO AFTER DEPLOYMENT

1. **Change the admin password** — Go to Profile → Change Password
2. **Create your real users** — Go to Users → Add User
3. **Create your projects** — Go to Projects → Add Project
4. **Set up lead sources** — Go to Sources (they come pre-loaded)
5. **Start adding leads** — Go to Leads → Add Lead or Import CSV

---

## IMPORTANT NOTES

- The app will automatically create the default admin account on first startup
- If the database is empty, it seeds sample data (5 projects, lead sources, etc.)
- The app auto-creates any missing database tables/columns on startup
- Sessions are stored in memory — restarting the app will log everyone out
- Uploaded files (CSV imports) are temporary and cleaned automatically

---

## UPDATING THE APP LATER

To update the app with new code:

1. Download the new package from Replit
2. In File Manager, delete the old `src/` folder
3. Upload and extract the new ZIP (same as Step 3)
4. Go to Node.js settings → click **Restart Application**
5. Your database data is safe — updates never delete your leads/users

---

## NEED HELP?

- See `TROUBLESHOOTING.md` for common problems and solutions
- See `HOSTINGER_DATABASE_SETUP.md` for detailed database instructions
