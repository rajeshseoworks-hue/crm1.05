# Rollback Guide — How to Undo a Failed Update

If an update goes wrong, follow this guide step by step. Stay calm — your data is safe.

---

## What Is a Rollback?

A rollback is when you put your CRM back to how it was **before** the failed update. Two things may need to be rolled back:

1. **The database** — if the update added new tables/columns or changed data
2. **The code files** — if the update changed any `.js` or `.ejs` files

The system automatically creates a database safety backup before every restore and every migration, so rolling back the database is always possible.

---

## When Should You Rollback?

- The CRM shows errors after an update
- A feature stops working
- You can't log in
- The dashboard or leads page won't load
- You see "500 Server Error" repeatedly

---

## Rollback the Database

### If you can still log in to LeadsLMS:

1. Log in as Admin
2. Open **System Tools**
3. Find the safety backup created right before the failed update — it will have:
   - Reason: `pre-migration-safety` or `pre-restore-safety`
   - The date/time matches when you ran the update
4. Click **Download** to save it (just to be safe)
5. Scroll to **Restore Database**
6. In **Option B**, pick that safety backup
7. Click **Restore** and confirm
8. Log out and log back in

### If you can't log in:

1. Open phpMyAdmin from Hostinger hPanel
2. Click your database
3. Click the **Operations** tab
4. Drop the database, then create it again with the same name
5. Click **Import** tab
6. Upload the safety backup `.sql` file you previously downloaded
7. Click Go
8. Try logging in again

---

## Rollback the Code Files

If the update broke the code, you need to put the previous version back:

1. Open **Hostinger File Manager**
2. Navigate to your CRM folder
3. Upload the previous version's zip file (the one you had before the update)
4. Right-click → Extract → Yes to All when asked to overwrite
5. Restart the app

**Tip:** Always keep the previous version's zip file on your computer for at least 2 weeks after each update.

---

## Full Recovery (Worst Case)

If both the database and files are broken:

1. **Restore the files** first (upload previous version zip + extract)
2. **Restart the app**
3. **Log in to LeadsLMS** as Admin
4. **Restore the database** from the safety backup using System Tools

Your CRM will be exactly as it was before the failed update.

---

## How to Avoid Needing a Rollback

1. **Download every backup** to your computer (don't just leave them on the server)
2. **Keep the previous version's zip** for at least 2 weeks after each update
3. **Read the changelog** before updating — see what's changed
4. **Test the update on a quiet day** — not on Friday afternoon
5. **Have a manual backup** before EVERY update, even small ones

---

## Need Help?

If you're stuck:
- Check your backup files exist (in `/your-crm-folder/backups/`)
- Check `BACKUP_RESTORE_GUIDE.md` for restore instructions
- Check the `system_audit_log` table in phpMyAdmin to see what happened recently
