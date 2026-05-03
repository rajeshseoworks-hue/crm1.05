# LeadsLMS v1.0.3 — Hostinger Install Guide

This release adds **Import Duplicate Control + Facebook Lead Ads (real Meta protocol) + Meta Conversions API** to your live CRM. It is safe for production: no destructive DB changes, no overwrites of `.env` or `uploads`.

---

## ⏱ Time required
~20 minutes (5 min backup + 5 min upload + 10 min Facebook setup if you want to use it).

---

## ⚠ Before you start — Manual MySQL Backup (phpMyAdmin)

1. Log in to **hPanel → Databases → phpMyAdmin** for your `leadslms` (or similarly named) database
2. Click your database name in the left sidebar
3. Click the **Export** tab at the top
4. Choose **Custom — display all possible options**
5. In **Tables**, click **Select All**
6. Under **Output**, choose **Save output to a file**
7. Under **Format-specific options**, set:
   - **Format:** SQL
   - ✅ Add `DROP TABLE / VIEW / PROCEDURE / FUNCTION / EVENT / TRIGGER` statement
   - ✅ Add `IF NOT EXISTS`
   - ✅ Use UTC timestamps
   - ✅ Dump data → INSERT
   - **Maximal length of created query** = `50000` (default)
8. Click **Export**
9. Save the file as `leadslms_backup_BEFORE_v1.0.3_<today>.sql` and keep it safe

## ⚠ Before you start — Manual File Backup (hPanel File Manager)

1. **hPanel → Files → File Manager**
2. Navigate to your CRM folder (e.g. `/domains/yourdomain.com/public_html/crm` or wherever LeadsLMS is installed)
3. Right-click the folder → **Compress** → Zip
4. Download the resulting `crm.zip` and rename it to `leadslms_files_BEFORE_v1.0.3.zip`
5. Keep it safe

---

## 📦 Step 1 — Upload v1.0.3

1. Download `LeadsLMS-v1.0.3.zip` from the Replit chat
2. **hPanel → Files → File Manager → your CRM folder**
3. Click **Upload** → select `LeadsLMS-v1.0.3.zip`
4. Right-click the uploaded zip → **Extract** → confirm overwrite of existing files

### Files NOT touched by the zip (do not contain these):
- ✅ `.env`
- ✅ `uploads/`
- ✅ `public/uploads/`
- ✅ `backups/`
- ✅ `node_modules/`

---

## 🗄 Step 2 — Run the new migration

1. **phpMyAdmin → your database → Import** tab
2. Click **Choose File** and select `migrations/20260503_02_v103_facebook_capi_import.sql` from inside the extracted zip (or from your local copy)
3. Click **Go**
4. You should see a green "Import has been successfully finished" message

This creates 5 new tables (all `CREATE IF NOT EXISTS`):
- `app_settings`
- `facebook_form_mappings`
- `facebook_integration_logs`
- `meta_capi_logs`
- `import_logs`

It does **NOT** modify or drop any existing table.

---

## 🔄 Step 3 — Redeploy the Node app (without restart button)

Pick **any one** of these:
- **A.** hPanel → Advanced → Node.js → click **Disable** then **Enable** for your CRM app
- **B.** File Manager → open `package.json` → press Save (no changes needed) — Hostinger detects the touch and restarts
- **C.** Create empty file `tmp/restart.txt` inside your CRM folder

Wait 5–10 seconds, then **Ctrl + F5** in your browser. The sidebar footer should now read **"LeadsLMS v1.0.3"** and you should see two new menu items under Settings: **Facebook Leads** and **Meta CAPI**.

---

## 🔧 Step 4 — Configure Facebook Lead Ads (only if you use it)

### A. In LeadsLMS:
1. Sidebar → **Facebook Leads**
2. Fill in:
   - **Meta App ID** (from developers.facebook.com → your app)
   - **Meta App Secret** (same place)
   - **Page Access Token** (Meta Business Suite → System Users → generate token with `leads_retrieval`, `pages_manage_metadata`, `pages_read_engagement`)
   - **Verify Token** — any random string you choose, e.g. `leadslms_verify_2026_xyz`
3. Tick **Enable Facebook Lead Ads integration** → **Save Settings**
4. Copy the **Webhook Callback URL** shown on screen
5. Click **Test Token** — should say "Token valid. App: …, Type: PAGE, Expires: …"

### B. In Meta for Developers:
1. Open developers.facebook.com → your App → Webhooks → **Page**
2. Paste the Webhook Callback URL from LeadsLMS
3. Paste your Verify Token (must match exactly)
4. Click **Verify and Save** — Meta will hit your URL and you'll get a green tick
5. Subscribe to the **leadgen** field for your Page

### C. Add a Form Mapping in LeadsLMS:
1. Facebook Leads → **Page & Form Mappings** → **Add Mapping**
2. Fill in:
   - **Page ID** (from Facebook Page → About → Page ID)
   - **Form ID** (from Meta Business Suite → Lead Center → your form)
   - **Form Name** (any label, e.g. "Green Villa 2 Lead Form")
   - **Project**, **Source**, **Default Status**, **Default Assigned Staff**
   - **Duplicate Action** — Skip (recommended)
3. **Save Mapping**

### D. Test the integration:
1. Facebook Leads → **Manual Test**
2. Open Meta's [Lead Ads Testing Tool](https://developers.facebook.com/tools/lead-ads-testing/), submit a test lead, copy the `leadgen_id`
3. Paste into LeadsLMS Manual Test → **Fetch & Import Test Lead**
4. You should see **"Lead imported successfully"** with a link to the new CRM lead

---

## 🔧 Step 5 — Configure Meta CAPI (only if you use it)

1. Sidebar → **Meta CAPI**
2. Fill in:
   - **Pixel ID** (from Meta Events Manager)
   - **CAPI Access Token** (Events Manager → Settings → Generate Access Token)
   - **Test Event Code** (Events Manager → Test Events tab — copy the code shown there)
3. Tick **Enable Conversions API** → **Save Settings**
4. Click **Send Test Event**
5. Open Meta Events Manager → **Test Events** tab — you should see a `Lead` event arrive within 2-3 seconds
6. **Important:** once everything works, **clear the Test Event Code field and Save** so live events go into reporting (not test stream)

---

## 🧪 Testing Checklist

| # | Test | Expected |
|---|------|----------|
| 1 | Import CSV with 10 rows; 3 mobiles already exist; toggle OFF | "Imported 7, Duplicates skipped 3, …" |
| 2 | Import same CSV with toggle ON | "Imported 10, Duplicates skipped 0, …" |
| 3 | Add Webhook URL + Verify Token in Meta | "Verify and Save" succeeds (green tick) |
| 4 | Submit Facebook test lead via Lead Ads Testing Tool | Lead appears in correct project, assigned to mapped staff, status = mapping default |
| 5 | Submit same FB test lead again (mapping = Skip) | Facebook Logs shows status = `duplicate_skipped`, no new CRM lead |
| 6 | Submit FB form with custom question | Main fields saved correctly; custom question text appears in lead remark prefixed with `[FB extras]` |
| 7 | CAPI → Pixel ID + Token + Test Event Code → Send Test Event | Meta Events Manager Test Events shows the event; CAPI Logs shows `test`/200 |
| 8 | Add a new lead manually via "+ New Lead" | CAPI Logs shows a `Lead` event with status `sent`/200 |

---

## ↩ Rollback (only if something goes wrong)

### Files
1. File Manager → your CRM folder → delete contents (KEEP `.env`, `uploads/`, `public/uploads/`, `backups/`)
2. Upload `leadslms_files_BEFORE_v1.0.3.zip` from the file backup → Extract → Overwrite

### Database
- v1.0.3 only **inserts new tables**. Nothing destructive happened. To roll back DB safely:
  ```sql
  DROP TABLE IF EXISTS app_settings;
  DROP TABLE IF EXISTS facebook_form_mappings;
  DROP TABLE IF EXISTS facebook_integration_logs;
  DROP TABLE IF EXISTS meta_capi_logs;
  DROP TABLE IF EXISTS import_logs;
  ```
  Run via phpMyAdmin → SQL tab.
- For full DB restore (only if data is corrupted): phpMyAdmin → Import → choose `leadslms_backup_BEFORE_v1.0.3_<date>.sql` → Go.

### Restart the app
- Disable → Enable in hPanel Node.js panel.

---

## ❓ FAQ

**Q. Do I need to set anything in `.env`?**
No. All Facebook + CAPI credentials are stored encrypted in the new `app_settings` table and managed from the admin UI.

**Q. Will my old `99acres / MagicBricks / Housing / WhatsApp` integrations break?**
No. The generic `/api/webhook/:source` endpoint is unchanged. Only Facebook gets a dedicated Meta-protocol path.

**Q. Will my existing leads be touched?**
No. v1.0.3 only adds new tables and reads/writes via `INSERT`. No `UPDATE` or `DELETE` runs against existing leads as part of installing this update.

**Q. Where do I see what was imported?**
- Lead Imports → check the green toast after each import (now shows full breakdown)
- For audit: query `SELECT * FROM import_logs ORDER BY created_at DESC LIMIT 50;` in phpMyAdmin

**Q. How do I know Facebook is sending me leads?**
- Sidebar → Facebook Leads → **Integration Logs** — every webhook event is logged with raw payload + fetched Graph payload + status badge.

**Q. CAPI test event went out but doesn't show in Events Manager?**
- Make sure the Test Event Code in LeadsLMS exactly matches the one shown in Meta Events Manager → Test Events tab. The code rotates if you close the tab.
