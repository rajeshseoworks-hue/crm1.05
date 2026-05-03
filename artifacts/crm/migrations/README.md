# Database Migrations

Each `.sql` file in this folder represents a one-time database change.

**Naming convention:** `YYYYMMDD_NN_short_description.sql`
Example: `20260503_01_add_system_migrations_table.sql`

**Rules:**
- Once a migration has been run on production, NEVER edit it. Add a new migration instead.
- Migration files run in alphabetical order.
- Each migration runs only once — the system tracks completed migrations in the `system_migrations` table.
- Keep each migration small and focused on one change.
