# Deployment Safety Checklist

Print this and check off each item before any update.

---

## ☐ Before the Update

- [ ] **Read the changelog** (`CHANGELOG.md`) to see what's changing
- [ ] **Check the time** — avoid Fridays and end-of-month busy periods
- [ ] **Tell your team** — let them know there will be 5-10 minutes of downtime
- [ ] **Create a manual backup** in System Tools
- [ ] **Download the backup** to your computer AND a cloud drive
- [ ] **Save the previous version's zip** on your computer (in case you need to rollback)

---

## ☐ During the Update

- [ ] Upload the new zip file via Hostinger File Manager
- [ ] Extract in the same folder, overwrite all
- [ ] Restart the app
- [ ] Wait at least 30 seconds before opening the site
- [ ] Hard-refresh the browser (Ctrl+Shift+R) to bypass cache

---

## ☐ After the Update

- [ ] Open **System Tools** as Admin
- [ ] Check the version number — should match the new version
- [ ] Run any pending migrations (click "Run X Pending" button)
- [ ] **Test login** — log out and log back in
- [ ] **Test Dashboard** loads correctly
- [ ] **Test Leads page** loads and shows data
- [ ] **Test creating a new lead**
- [ ] **Test User/Team page** (Admin only)
- [ ] **Test Projects page**
- [ ] **Test Reports**
- [ ] **Test on mobile** — open the site on your phone
- [ ] Tell your team the update is complete

---

## ☐ If Anything Goes Wrong

- [ ] Don't panic — your safety backup is on the server
- [ ] Open `ROLLBACK_GUIDE.md` and follow it step by step
- [ ] Restore the database safety backup
- [ ] Re-upload the previous version's zip if files are broken

---

## Things to NEVER Do

- ❌ Edit the database directly through phpMyAdmin to add/remove columns
- ❌ Delete the `backups/` folder
- ❌ Delete the `migrations/` folder
- ❌ Delete files in `node_modules/` (it will redownload, takes time)
- ❌ Edit `.env` while the app is running (it won't pick up changes until restart)
- ❌ Update during work hours when the team is using the CRM
- ❌ Skip the backup step "just this once"
