# LeadsLMS — Hostinger Deployment Guide

**For beginners. No terminal needed. No manual npm commands needed.**

The app handles everything automatically when you upload and save.

---

## PRE-DEPLOY CHECKLIST

Have these ready before you start:

- [ ] Hostinger plan that supports Node.js (VPS or Business Web Hosting)
- [ ] A domain or subdomain ready (example: crm.yourdomain.com)
- [ ] The `leadslms-hostinger.zip` file downloaded
- [ ] About 20–30 minutes of free time
- [ ] A pen and paper to write down your database details

---

## THE EXACT ORDER — DO THESE IN ORDER

```
STEP 1 → Create Database
STEP 2 → Import Database File
STEP 3 → Create Node.js App in hPanel
STEP 4 → Upload Files
STEP 5 → Set Environment Variables
STEP 6 → Save → App Starts Automatically
STEP 7 → Test Login
```

No npm. No terminal. No manual commands.

---

## STEP 1: Create Your MySQL Database

> **What you are doing:** Creating an empty database that will store all your CRM data (leads, users, etc.)

1. Go to **https://hpanel.hostinger.com** and log in
2. In the left sidebar, click **Databases**
3. Click **MySQL Databases**
4. You will see a form. Fill it in:

   ```
   Database Name: leadslms
   Username:      leadslms_user
   Password:      [click Generate button]
   ```

5. Click **Create**

6. ✏️ **Write these down now** (you will need them in Step 5):

   ```
   Full Database Name:  u_______ leadslms   ← Hostinger adds a prefix like u123456789_
   Full Username:       u_______ leadslms_user
   Password:            _______________
   ```

   > The full names include a prefix Hostinger adds automatically. Copy the FULL names with the prefix.

---

## STEP 2: Import the Database File

> **What you are doing:** Loading the table structure into your empty database so the app knows what to store.

1. Still in hPanel, go to **Databases** → **phpMyAdmin**
2. Click **Enter phpMyAdmin** next to the database you just created
3. phpMyAdmin opens in a new tab
4. Click the **Import** tab at the top of the screen
5. Click **Choose File** → find and select `schema.sql` from the ZIP you downloaded
6. Leave all other settings as they are
7. Scroll to the bottom and click the **Go** button
8. Wait — it should take 5–15 seconds
9. You will see a green message: **"Import has been successfully finished"**
10. Close phpMyAdmin tab

> If you see a red error message instead, see TROUBLESHOOTING.md → "Database Import Errors"

---

## STEP 3: Create Your Node.js Application

> **What you are doing:** Telling Hostinger "I want to run a Node.js app on this domain."

1. In hPanel, look for **Node.js** in the sidebar (sometimes under "Advanced" or "Website")
2. Click **Node.js**
3. Click **Create Application**
4. Fill in the form exactly like this:

   | Field | What to type |
   |-------|-------------|
   | **Node.js version** | Choose `18.x` or `20.x` (pick the highest available) |
   | **Application mode** | Production |
   | **Application root** | The folder for your domain (usually `public_html` or `domains/yourdomain.com/public_html`) |
   | **Application URL** | Your domain (example: `crm.yourdomain.com`) |
   | **Application startup file** | `app.js` |

   > **The startup file must be `app.js`** — this is the file that starts everything.

5. Click **Create** — do NOT click anything else yet

---

## STEP 4: Upload Your Files

> **What you are doing:** Putting all the CRM code files onto Hostinger's server.

1. In hPanel, go to **Files** → **File Manager**
2. Navigate to the folder you set as Application Root in Step 3
   - Usually: click `public_html`
   - If subdomain: click `domains` → your subdomain folder → `public_html`
3. If there is an `index.html` file already there, right-click it → **Delete**
4. Click **Upload** button in the top toolbar
5. Select `leadslms-hostinger.zip` from your computer
6. Wait for the upload to finish (the file is around 500KB, should take under a minute)
7. After upload, find the ZIP file in the file list
8. Right-click the ZIP file → click **Extract**
9. When asked where to extract: choose **Current directory** (or leave blank)
10. Click **Extract** / **OK**
11. Wait for extraction to finish
12. You should now see these files in the folder:
    ```
    app.js          ← the startup file
    package.json    ← dependency list
    src/            ← app code folder
    public/         ← images and icons
    schema.sql      ← database file (already imported)
    ```
13. Right-click the ZIP file → **Delete** (clean up)

> **Important:** Make sure `app.js` is directly inside your Application Root folder, not inside a subfolder.

---

## STEP 5: Set Your Environment Variables

> **What you are doing:** Giving the app your database details and security settings so it can connect and run.

1. Go back to **Node.js** in hPanel
2. Find your application in the list and click **Edit** or click on its name
3. Look for the section called **Environment Variables**
4. Add each variable below — one at a time. For each one:
   - Type the **Name** in the first box
   - Type the **Value** in the second box
   - Click **Add** or the `+` button

---

### Variables to Add:

**Variable 1:**
```
Name:  NODE_ENV
Value: production
```

**Variable 2:**
```
Name:  DB_HOST
Value: 127.0.0.1
```
> ⚠️ Must be `127.0.0.1` — NOT "localhost". Hostinger's MySQL rejects "localhost".

**Variable 3:**
```
Name:  DB_PORT
Value: 3306
```

**Variable 4:**
```
Name:  DB_NAME
Value: [your full database name from Step 1]
```
> Example: `u123456789_leadslms`

**Variable 5:**
```
Name:  DB_USER
Value: [your full database username from Step 1]
```
> Example: `u123456789_leadslms_user`

**Variable 6:**
```
Name:  DB_PASSWORD
Value: [your database password from Step 1]
```

**Variable 7:**
```
Name:  SESSION_SECRET
Value: MyLeadsCRM2024SecretKey!@#XYZ789
```
> This can be any random text. Just make it long. Do not share it with anyone.

**Variable 8:**
```
Name:  APP_URL
Value: https://crm.yourdomain.com
```
> Use your actual domain. No trailing slash. Include https://

---

## STEP 6: Save and Let It Start

1. After adding all environment variables, click **Save** or **Restart**
2. The app will now:
   - **Automatically install its dependencies** (first time only — takes 30–60 seconds)
   - **Connect to your database**
   - **Start the server**
3. Wait 60–90 seconds on the first run (dependencies install automatically)
4. On future restarts it will start in 5–10 seconds

> You do NOT need to run npm install. You do NOT need a terminal. The app handles this itself.

---

## STEP 7: Test Your App

1. Open your domain in a browser: `https://crm.yourdomain.com`
2. You should see the **login page**
3. Log in with the default admin account:
   ```
   Email:    admin@recrm.com
   Password: Admin@123
   ```
4. After login, you should see the **dashboard**

---

## WHAT TO DO FIRST AFTER LOGGING IN

1. **Change admin password** — Top right → Profile → Change Password
2. **Create your team members** — Users → Add User
3. **Create your projects** — Projects → Add Project
4. **Start adding leads** — Leads → Add Lead

---

## POST-DEPLOY CHECKLIST

- [ ] Login page opens at your domain
- [ ] Can log in with admin@recrm.com / Admin@123
- [ ] Dashboard loads
- [ ] Can open the Leads page
- [ ] Can add a test lead
- [ ] Can log out and log back in

---

## UPDATING THE APP IN THE FUTURE

When there is a new version of the CRM:

1. Download the new `leadslms-hostinger.zip`
2. Go to File Manager → your application folder
3. Delete the old `src/` folder (right-click → Delete)
4. Delete the old `app.js` file
5. Upload and extract the new ZIP (same as Step 4)
6. In hPanel → Node.js → click **Restart**
7. Wait 30 seconds — done

> Your database data (leads, users, etc.) is always safe. Updates never touch your data.

---

## NEED HELP?

- See `TROUBLESHOOTING.md` for common problems and fixes
- See `HOSTINGER_DATABASE_SETUP.md` for detailed database help
