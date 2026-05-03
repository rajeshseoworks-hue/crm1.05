# How to Update LeadsLMS Safely

This guide is written in plain language. No technical knowledge needed.

---

## Before You Start (Important!)

**Always create a backup first.** Even if the update looks safe, do this every time.

1. Log in to LeadsLMS as Admin
2. Click **System Tools** in the left sidebar
3. Click the **Create Backup** button (top right of the Backups card)
4. Wait until you see "Backup created" message
5. Click the **download** icon next to the new backup and save the file on your computer

You now have a safety copy of your database. If anything goes wrong, you can restore it.

---

## Step-by-Step Update

### Step 1 — Download the Update File

You will be given a file like `LeadsLMS-v1.0.1.zip`.

### Step 2 — Upload it to Your Server

1. Log in to **Hostinger hPanel**
2. Open **File Manager**
3. Navigate to your CRM folder (where `app.js` is)
4. Click **Upload** and select the zip file
5. Right-click the zip → **Extract** in the same folder
6. When it asks to overwrite — click **Yes to All**

### Step 3 — Restart the App

Restart your Node.js app the same way you started it the first time.

### Step 4 — Run Database Updates (if any)

1. Log in to LeadsLMS as Admin
2. Open **System Tools** in the sidebar
3. Look at the **Database Migrations** section
4. If you see "Run X Pending" button, click it
5. The system will automatically backup before running, then apply the updates
6. You should see "X migration(s) applied successfully"

### Step 5 — Verify

1. Look at the version number in the bottom-left corner of the sidebar
2. It should match the new version
3. Test these basic things:
   - Log out and log back in
   - Open Leads page
   - Open Dashboard
   - Open Reports

If everything works — you're done!

---

## What If the Update Fails?

**Don't panic.** You have a backup.

1. Open **System Tools**
2. Scroll to the **Restore Database** section
3. In **Option B**, pick the safety backup created right before the update (the one with reason "pre-migration-safety" or "manual" you made yourself)
4. Click **Restore**
5. Confirm — wait for "Restore complete" message
6. Log out and log back in

Your database is now back to where it was before the update.

If files were also corrupted, re-upload the previous version's zip file the same way you uploaded the new one.

---

## How to Check Your Current Version

- **In sidebar** — bottom of the menu shows "LeadsLMS v1.0.0"
- **In System Tools** — top right shows the version badge
- **In file** — open `CHANGELOG.md` in your CRM folder to see what's new in each version

---

## Need Help?

Read these files in your CRM folder:
- `BACKUP_RESTORE_GUIDE.md` — full backup/restore instructions
- `ROLLBACK_GUIDE.md` — how to undo a failed update
- `DEPLOYMENT_SAFETY_CHECKLIST.md` — safety checks before any update
