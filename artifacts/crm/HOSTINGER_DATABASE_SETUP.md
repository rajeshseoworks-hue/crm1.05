# LeadsLMS — Database Setup Guide for Hostinger

Detailed instructions for setting up your MySQL database on Hostinger.

---

## CREATING THE DATABASE

1. Log in to hPanel: https://hpanel.hostinger.com
2. In the left sidebar, click **Databases**
3. Click **MySQL Databases**
4. You will see a form:

   **MySQL Database Name:**
   - Type a short name, like `leadslms`
   - Hostinger will add a prefix (e.g., `u123456789_leadslms`)
   - Write down the FULL name including the prefix

   **MySQL Username:**
   - Type a short name, like `leadslms_user`
   - Hostinger will add a prefix (e.g., `u123456789_leadslms_user`)
   - Write down the FULL name including the prefix

   **Password:**
   - Click **Generate** to create a strong password
   - Write down this password immediately — you cannot see it again

5. Click **Create**

---

## IMPORTING THE SCHEMA

The `schema.sql` file creates all the tables your CRM needs. You must import it before the app can work.

### Method 1: phpMyAdmin (Recommended)

1. In hPanel, go to **Databases** → **phpMyAdmin**
2. Click **Enter phpMyAdmin** next to your database
3. Click the **Import** tab at the top
4. Click **Choose File** → select `schema.sql` from your downloaded package
5. Leave all settings as default
6. Click **Go** at the bottom
7. Wait for the green "Import has been successfully finished" message

### Method 2: Terminal (Advanced Users Only)

If you have SSH access:
```
mysql -u YOUR_DB_USER -p YOUR_DB_NAME < schema.sql
```

---

## VERIFYING THE IMPORT

After importing, check that tables were created:

1. In phpMyAdmin, click your database name in the left sidebar
2. You should see these tables:
   - users
   - projects
   - leads
   - lead_sources
   - lead_statuses
   - lead_custom_fields
   - lead_custom_field_values
   - lead_activity_logs
   - lead_call_logs
   - lead_visits
   - lead_staff_tracks
   - lead_track_logs
   - user_projects
   - whatsapp_templates
   - integrations
   - integration_mappings
   - integration_logs
   - push_subscriptions

If you see all these tables, your database is ready.

---

## COMMON IMPORT ERRORS

### "Access denied for user"
- Your username or password is wrong
- Go back to Databases in hPanel and verify the FULL username (with prefix)

### "Database does not exist"
- You selected the wrong database in phpMyAdmin
- Make sure you click your database name in the left panel before importing

### "Table already exists"
- This is OK — the schema uses `CREATE TABLE IF NOT EXISTS`
- The import should still succeed

### "Foreign key constraint fails"
- The schema file handles this with `SET FOREIGN_KEY_CHECKS = 0`
- If you still see this error, try importing the file again

---

## DATABASE ENVIRONMENT VARIABLES

After creating the database, you need these values for your environment variables:

| Variable | Where to Find |
|----------|--------------|
| `DB_HOST` | Always use `127.0.0.1` |
| `DB_PORT` | Always use `3306` |
| `DB_NAME` | The FULL database name with prefix (from Step 4 above) |
| `DB_USER` | The FULL username with prefix (from Step 4 above) |
| `DB_PASSWORD` | The password you wrote down (from Step 4 above) |

---

## BACKING UP YOUR DATABASE

Once your CRM has real data, back it up regularly:

1. Go to phpMyAdmin
2. Click your database name
3. Click **Export** tab
4. Select **Quick** method
5. Click **Go**
6. Save the downloaded .sql file somewhere safe

Do this at least once a week, or before any app update.
