# Backup and Restore Guide

Plain-language guide for backing up and restoring your LeadsLMS database.

---

## Why You Should Backup

Your database holds everything: leads, follow-ups, team members, projects, settings. If something goes wrong (server crash, accidental deletion, failed update), the only way to get your data back is from a backup.

**Recommendation:** Create a manual backup at least once a week. The system also creates automatic safety backups before every restore or migration.

---

## Creating a Backup

1. Log in to LeadsLMS as Admin
2. Click **System Tools** in the left sidebar
3. In the **Database Backups** card, click the **Create Backup** button (top right)
4. Confirm the prompt
5. Wait — for a normal-sized database this takes a few seconds
6. You will see "Backup created: leadslms_backup_YYYY-MM-DD_HH-MM-SS.sql"

The backup is now stored safely on your server in a private folder that nobody can access from the internet.

---

## Downloading a Backup to Your Computer

We strongly recommend downloading every backup to your own computer (or Google Drive). This way, even if your hosting server fails, your data is safe.

1. Open **System Tools**
2. Find the backup in the **Database Backups** table
3. Click the **download icon** (blue arrow) on the right
4. Save the file somewhere safe — a folder named "LeadsLMS Backups" on your computer is a good idea

---

## Deleting Old Backups

To save space:

1. Open **System Tools**
2. Find the backup you want to delete
3. Click the **red trash icon**
4. Confirm

Tip: Keep at least the last 3-5 backups on the server, and download older ones to your computer before deleting.

---

## Restoring from a Backup

**Warning:** Restore replaces all current data with the data from the backup. If you have new leads or changes since the backup was made, those will be lost.

The system **automatically creates a safety backup right before restoring**, so even if you restore the wrong file, you can restore that safety backup to undo it.

### Restore Method 1 — Using a backup already on the server

1. Open **System Tools**
2. Scroll to **Restore Database**
3. In **Option B**, click the dropdown and pick the backup you want
4. Click **Restore**
5. Confirm twice
6. Wait for the success message
7. **Log out and log back in** — important!

### Restore Method 2 — Uploading a backup from your computer

1. Open **System Tools**
2. Scroll to **Restore Database**
3. In **Option A**, click **Choose File** and pick a `.sql` backup file from your computer
4. Click **Restore**
5. Confirm twice
6. Wait for the success message
7. **Log out and log back in**

---

## What's Inside a Backup?

Every backup contains:

- All leads
- All users (team members)
- All projects
- All custom fields
- All lead notes and follow-ups
- All statuses and sources
- All WhatsApp templates
- All settings
- All system tables (audit log, backups, migrations)

Basically: a complete copy of your database that can be used to rebuild it from scratch.

---

## Where Are Backups Stored?

On your Hostinger server, in the folder:

`/your-crm-folder/backups/`

This folder is protected — nobody can download files from it through a web browser without going through System Tools (which requires Admin login).

---

## Troubleshooting

**"Backup failed" error:**
- Check that your database password is correct in the `.env` file
- Check that you have free disk space on your server

**"Restore failed at statement #X" error:**
- The backup file may be from a different/newer version of LeadsLMS
- Check that you uploaded a `.sql` file (not a `.zip`)
- Try the safety backup that was created automatically

**Can't see System Tools in sidebar:**
- You must be logged in as **Admin** (not staff or manager)
