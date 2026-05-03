// ─────────────────────────────────────────────────────────────────────────────
// STEP 1 — Load environment variables FIRST, before anything else.
// ─────────────────────────────────────────────────────────────────────────────
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

// ─────────────────────────────────────────────────────────────────────────────
// STEP 2 — Validate required environment variables.
// In Replit dev (PostgreSQL mode), DB_* vars are not required.
// On Hostinger production (MySQL mode), all DB_* vars are required.
// ─────────────────────────────────────────────────────────────────────────────
const isPostgresMode = process.env.DB_CLIENT === 'pg' || (!process.env.DB_HOST && !!process.env.PGHOST);
const REQUIRED_VARS = isPostgresMode
  ? ['SESSION_SECRET']
  : ['NODE_ENV', 'DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD', 'SESSION_SECRET'];
const missing = REQUIRED_VARS.filter(k => !process.env[k]);
if (missing.length > 0) {
  console.error('');
  console.error('╔══════════════════════════════════════════════════════════╗');
  console.error('║         STARTUP FAILED — Missing environment vars        ║');
  console.error('╚══════════════════════════════════════════════════════════╝');
  missing.forEach(k => console.error('  ✗ Missing:', k));
  console.error('');
  console.error('  Set these in hPanel → Node.js → Environment Variables');
  console.error('  then restart the application.');
  console.error('');
  process.exit(1);
}

console.log('');
console.log('╔══════════════════════════════════════════════════════════╗');
console.log('║                 LeadsLMS — Starting Up                  ║');
console.log('╚══════════════════════════════════════════════════════════╝');
console.log('[ENV] NODE_ENV     :', process.env.NODE_ENV);
console.log('[ENV] PORT         :', process.env.PORT || '3000');
console.log('[ENV] APP_URL      :', process.env.APP_URL || '(not set)');
console.log('[ENV] DB_HOST      :', process.env.DB_HOST);
console.log('[ENV] DB_PORT      :', process.env.DB_PORT);
console.log('[ENV] DB_NAME      :', process.env.DB_NAME);
console.log('[ENV] DB_USER      :', process.env.DB_USER);
console.log('[ENV] DB_PASSWORD  : (hidden)');
console.log('[ENV] VAPID keys   :', process.env.VAPID_PUBLIC_KEY ? 'set' : 'not set (push notifications disabled)');
console.log('');

// ─────────────────────────────────────────────────────────────────────────────
// STEP 3 — Load application modules (after env is ready).
// ─────────────────────────────────────────────────────────────────────────────
const app = require('./app');
const { getPool, testConnection, query, queryOne, execute } = require('./db/connection');

const PORT = Number(process.env.PORT || 3000);

// ─────────────────────────────────────────────────────────────────────────────
// STEP 4 — Database helpers
// ─────────────────────────────────────────────────────────────────────────────
function tableExists(name) {
  return query(
    "SELECT COUNT(*) as cnt FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?",
    [name]
  ).then(rows => parseInt(rows[0].cnt || rows[0].count || '0') > 0);
}

async function ensureMysqlTables() {
  if (!(await tableExists('whatsapp_templates'))) {
    console.log('[DB] Creating whatsapp_templates...');
    await query(`
      CREATE TABLE IF NOT EXISTS whatsapp_templates (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        user_id INT UNSIGNED NOT NULL,
        name VARCHAR(100) NOT NULL,
        body TEXT NOT NULL,
        is_active TINYINT(1) NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_user (user_id),
        CONSTRAINT fk_wat_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  }

  if (!(await tableExists('integrations'))) {
    console.log('[DB] Creating integrations tables...');
    await query(`
      CREATE TABLE IF NOT EXISTS integrations (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        source_key VARCHAR(50) NOT NULL UNIQUE,
        source_name VARCHAR(100) NOT NULL,
        status VARCHAR(20) DEFAULT 'not_connected',
        api_key VARCHAR(100),
        settings TEXT DEFAULT '{}',
        last_sync_at TIMESTAMP NULL,
        last_error TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await query(`
      CREATE TABLE IF NOT EXISTS integration_mappings (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        integration_id INT UNSIGNED NOT NULL,
        external_ref VARCHAR(255) NOT NULL,
        project_id INT UNSIGNED NULL,
        default_status VARCHAR(50) DEFAULT 'New Lead',
        default_assigned_to INT UNSIGNED NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_im_integration FOREIGN KEY (integration_id) REFERENCES integrations(id) ON DELETE CASCADE,
        CONSTRAINT fk_im_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL,
        CONSTRAINT fk_im_user FOREIGN KEY (default_assigned_to) REFERENCES users(id) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await query(`
      CREATE TABLE IF NOT EXISTS integration_logs (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        integration_id INT UNSIGNED NOT NULL,
        event_type VARCHAR(50) NOT NULL,
        status VARCHAR(20) NOT NULL,
        payload TEXT,
        error_message TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_integration (integration_id),
        INDEX idx_created (created_at),
        CONSTRAINT fk_il_integration FOREIGN KEY (integration_id) REFERENCES integrations(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('[DB] Integrations tables created.');
  }

  if (!(await tableExists('lead_staff_tracks'))) {
    console.log('[DB] Creating lead_staff_tracks tables...');
    await query(`
      CREATE TABLE IF NOT EXISTS lead_staff_tracks (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        lead_id INT UNSIGNED NOT NULL,
        staff_id INT UNSIGNED NOT NULL,
        assigned_by INT UNSIGNED NULL,
        status VARCHAR(50) DEFAULT 'New Lead',
        last_remark TEXT,
        next_followup_date DATE NULL,
        next_followup_time TIME NULL,
        followup_notified TINYINT(1) NOT NULL DEFAULT 0,
        visit_status VARCHAR(20) NULL,
        visit_date DATE NULL,
        visit_time TIME NULL,
        visit_owner VARCHAR(100),
        visited_by VARCHAR(100),
        visit_feedback TEXT,
        first_actioned_at TIMESTAMP NULL,
        assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_lead_staff (lead_id, staff_id),
        INDEX idx_lst_staff (staff_id),
        INDEX idx_lst_lead (lead_id),
        CONSTRAINT fk_lst_lead FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE,
        CONSTRAINT fk_lst_staff FOREIGN KEY (staff_id) REFERENCES users(id) ON DELETE CASCADE,
        CONSTRAINT fk_lst_assigned_by FOREIGN KEY (assigned_by) REFERENCES users(id) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await query(`
      CREATE TABLE IF NOT EXISTS lead_track_logs (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        lead_id INT UNSIGNED NOT NULL,
        staff_id INT UNSIGNED NOT NULL,
        action VARCHAR(100) NOT NULL,
        description TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_ltl_lead (lead_id),
        INDEX idx_ltl_staff (staff_id),
        CONSTRAINT fk_ltl_lead FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE,
        CONSTRAINT fk_ltl_staff FOREIGN KEY (staff_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('[DB] lead_staff_tracks tables created.');
  }

  if (!(await tableExists('push_subscriptions'))) {
    await query(`
      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        user_id INT UNSIGNED NOT NULL,
        endpoint TEXT NOT NULL,
        p256dh VARCHAR(500) NOT NULL,
        auth VARCHAR(500) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_ps_user (user_id),
        UNIQUE KEY uq_endpoint (endpoint(500))
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('[DB] push_subscriptions table created.');
  }

  // Safe column migrations — will not fail if column already exists
  const checkCol = (tbl, col) => query(
    "SELECT COUNT(*) as cnt FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?",
    [tbl, col]
  ).then(r => parseInt(r[0].cnt || '0') > 0);

  if (!(await checkCol('leads', 'followup_notified'))) {
    await query("ALTER TABLE leads ADD COLUMN followup_notified TINYINT(1) NOT NULL DEFAULT 0");
    console.log('[DB] Added followup_notified to leads.');
  }
  if (!(await checkCol('lead_staff_tracks', 'followup_notified'))) {
    await query("ALTER TABLE lead_staff_tracks ADD COLUMN followup_notified TINYINT(1) NOT NULL DEFAULT 0");
    console.log('[DB] Added followup_notified to lead_staff_tracks.');
  }
  if (!(await checkCol('leads', 'interest_level'))) {
    await query("ALTER TABLE leads ADD COLUMN interest_level VARCHAR(10) NULL");
    console.log('[DB] Added interest_level to leads.');
  }
  if (!(await checkCol('leads', 'last_call_time'))) {
    await query("ALTER TABLE leads ADD COLUMN last_call_time TIMESTAMP NULL");
    console.log('[DB] Added last_call_time to leads.');
  }
  if (!(await checkCol('leads', 'last_whatsapp_time'))) {
    await query("ALTER TABLE leads ADD COLUMN last_whatsapp_time TIMESTAMP NULL");
    console.log('[DB] Added last_whatsapp_time to leads.');
  }
  if (!(await checkCol('leads', 'last_update_time'))) {
    await query("ALTER TABLE leads ADD COLUMN last_update_time TIMESTAMP NULL");
    console.log('[DB] Added last_update_time to leads.');
  }
  if (!(await tableExists('lead_call_logs'))) {
    console.log('[DB] Creating lead_call_logs...');
    await query(`
      CREATE TABLE IF NOT EXISTS lead_call_logs (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        lead_id INT UNSIGNED NOT NULL,
        user_id INT UNSIGNED NOT NULL,
        outcome VARCHAR(50) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_lcl_lead (lead_id),
        INDEX idx_lcl_user (user_id),
        INDEX idx_lcl_created (created_at),
        CONSTRAINT fk_lcl_lead FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE,
        CONSTRAINT fk_lcl_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('[DB] lead_call_logs created.');
  }
}

async function ensurePostgresTables() {
  const pool = getPool();

  const wtCheck = await query("SELECT COUNT(*) as cnt FROM information_schema.tables WHERE table_name = 'whatsapp_templates'");
  if (parseInt(wtCheck[0].cnt || '0') === 0) {
    await pool.query(`CREATE TABLE whatsapp_templates (
      id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name VARCHAR(100) NOT NULL, body TEXT NOT NULL, is_active BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`);
  }

  const intCheck = await query("SELECT COUNT(*) as cnt FROM information_schema.tables WHERE table_name = 'integrations'");
  if (parseInt(intCheck[0].cnt || '0') === 0) {
    await pool.query(`CREATE TABLE integrations (
      id SERIAL PRIMARY KEY, source_key VARCHAR(50) NOT NULL UNIQUE, source_name VARCHAR(100) NOT NULL,
      status VARCHAR(20) DEFAULT 'not_connected', api_key VARCHAR(100), settings TEXT DEFAULT '{}',
      last_sync_at TIMESTAMP, last_error TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`);
    await pool.query(`CREATE TABLE integration_mappings (
      id SERIAL PRIMARY KEY, integration_id INTEGER NOT NULL REFERENCES integrations(id) ON DELETE CASCADE,
      external_ref VARCHAR(255) NOT NULL, project_id INTEGER REFERENCES projects(id),
      default_status VARCHAR(50) DEFAULT 'New Lead', default_assigned_to INTEGER REFERENCES users(id),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`);
    await pool.query(`CREATE TABLE integration_logs (
      id SERIAL PRIMARY KEY, integration_id INTEGER NOT NULL REFERENCES integrations(id) ON DELETE CASCADE,
      event_type VARCHAR(50) NOT NULL, status VARCHAR(20) NOT NULL, payload TEXT, error_message TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`);
  }

  const trackCheck = await query("SELECT COUNT(*) as cnt FROM information_schema.tables WHERE table_name = 'lead_staff_tracks'");
  if (parseInt(trackCheck[0].cnt || '0') === 0) {
    await pool.query(`CREATE TABLE lead_staff_tracks (
      id SERIAL PRIMARY KEY, lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
      staff_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      assigned_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      status VARCHAR(50) DEFAULT 'New Lead', last_remark TEXT,
      next_followup_date DATE, next_followup_time TIME, followup_notified BOOLEAN DEFAULT FALSE,
      visit_status VARCHAR(20), visit_date DATE, visit_time TIME, visit_owner VARCHAR(100),
      visited_by VARCHAR(100), visit_feedback TEXT, first_actioned_at TIMESTAMP,
      assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(lead_id, staff_id)
    )`);
    await pool.query(`CREATE TABLE lead_track_logs (
      id SERIAL PRIMARY KEY, lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
      staff_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      action VARCHAR(100) NOT NULL, description TEXT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_lst_staff ON lead_staff_tracks(staff_id)`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_lst_lead ON lead_staff_tracks(lead_id)`);
  }

  const psCheck = await query("SELECT COUNT(*) as cnt FROM information_schema.tables WHERE table_name = 'push_subscriptions'");
  if (parseInt(psCheck[0].cnt || '0') === 0) {
    await pool.query(`CREATE TABLE push_subscriptions (
      id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      endpoint TEXT NOT NULL UNIQUE, p256dh VARCHAR(500) NOT NULL, auth VARCHAR(500) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`);
  }

  await pool.query(`ALTER TABLE leads ADD COLUMN IF NOT EXISTS followup_notified BOOLEAN DEFAULT FALSE`);
  await pool.query(`ALTER TABLE lead_staff_tracks ADD COLUMN IF NOT EXISTS followup_notified BOOLEAN DEFAULT FALSE`);
  await pool.query(`ALTER TABLE leads ADD COLUMN IF NOT EXISTS interest_level VARCHAR(10)`);
  await pool.query(`ALTER TABLE leads ADD COLUMN IF NOT EXISTS last_call_time TIMESTAMP`);
  await pool.query(`ALTER TABLE leads ADD COLUMN IF NOT EXISTS last_whatsapp_time TIMESTAMP`);
  await pool.query(`ALTER TABLE leads ADD COLUMN IF NOT EXISTS last_update_time TIMESTAMP`);

  const clCheck = await query("SELECT COUNT(*) as cnt FROM information_schema.tables WHERE table_name = 'lead_call_logs'");
  if (parseInt(clCheck[0].cnt || '0') === 0) {
    await pool.query(`CREATE TABLE lead_call_logs (
      id SERIAL PRIMARY KEY,
      lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      outcome VARCHAR(50),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_lcl_lead ON lead_call_logs(lead_id)`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_lcl_user ON lead_call_logs(user_id)`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_lcl_created ON lead_call_logs(created_at)`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 5 — Main startup: DB test → schema check → migrations → seed → listen
// ─────────────────────────────────────────────────────────────────────────────
async function startup() {
  // 5a. Test the DB connection before anything else
  console.log('[STARTUP] Testing database connection...');
  try {
    await testConnection();
    console.log('[STARTUP] Database connection OK.');
  } catch (err) {
    console.error('');
    console.error('╔══════════════════════════════════════════════════════════╗');
    console.error('║          STARTUP FAILED — Cannot connect to database     ║');
    console.error('╚══════════════════════════════════════════════════════════╝');
    console.error('  Error:', err.message);
    console.error('');
    console.error('  Common fixes:');
    console.error('  1. Check DB_HOST — must be 127.0.0.1 (not localhost)');
    console.error('  2. Check DB_USER, DB_PASSWORD, DB_NAME match your hPanel database');
    console.error('  3. Make sure the MySQL database exists in hPanel');
    console.error('  4. Check that your DB user has full privileges on the database');
    console.error('');
    process.exit(1);
  }

  const pool = getPool();
  const isPostgres = pool._isPostgres;

  // 5b. Check that schema was imported (users table must exist)
  console.log('[STARTUP] Checking database schema...');
  let usersTableExists = false;
  try {
    const userCheck = await query(
      "SELECT COUNT(*) as cnt FROM information_schema.tables WHERE table_name = 'users'"
    );
    usersTableExists = parseInt(userCheck[0].cnt || userCheck[0].count || '0') > 0;
  } catch (err) {
    console.error('[STARTUP] Could not check schema:', err.message);
  }

  if (!usersTableExists && !isPostgres) {
    console.error('');
    console.error('╔══════════════════════════════════════════════════════════╗');
    console.error('║          STARTUP FAILED — Database tables missing        ║');
    console.error('╚══════════════════════════════════════════════════════════╝');
    console.error('  The "users" table does not exist in your database.');
    console.error('');
    console.error('  Fix: Import schema.sql into your database using phpMyAdmin:');
    console.error('  1. Open phpMyAdmin in hPanel');
    console.error('  2. Select your database');
    console.error('  3. Click Import → choose schema.sql → click Go');
    console.error('  4. Restart the Node.js application');
    console.error('');
    process.exit(1);
  }

  // 5c. Run migrations (add any missing tables/columns)
  console.log('[STARTUP] Running migrations...');
  try {
    if (isPostgres) {
      await ensurePostgresTables();
    } else {
      await ensureMysqlTables();
    }
    console.log('[STARTUP] Migrations complete.');
  } catch (err) {
    console.error('[STARTUP] Migration warning:', err.message);
    // Non-fatal — continue startup
  }

  // 5c2. Run versioned migrations from /migrations folder (system_migrations, etc.)
  try {
    const { runPendingMigrations, getPendingMigrations } = require('./db/migrate');
    const pending = await getPendingMigrations();
    if (pending.length > 0) {
      console.log(`[STARTUP] Running ${pending.length} pending versioned migration(s)...`);
      const results = await runPendingMigrations('system-startup');
      const ok = results.filter(r => r.status === 'success').length;
      const failed = results.filter(r => r.status === 'failed');
      console.log(`[STARTUP] Versioned migrations: ${ok} applied, ${failed.length} failed.`);
      if (failed.length) console.error('[STARTUP] First failure:', failed[0]);
    } else {
      console.log('[STARTUP] No pending versioned migrations.');
    }
  } catch (err) {
    console.error('[STARTUP] Versioned migration warning:', err.message);
  }

  // 5d. Seed default integration sources
  try {
    const integrationSources = ['Facebook Lead Ads', '99acres', 'MagicBricks', 'Housing', 'WhatsApp Business API'];
    for (const src of integrationSources) {
      const exists = await queryOne('SELECT id FROM lead_sources WHERE name = ?', [src]);
      if (!exists) {
        await execute("INSERT INTO lead_sources (name, status) VALUES (?, 'active')", [src]);
      }
    }
  } catch (err) {
    console.error('[STARTUP] Source seeding warning:', err.message);
    // Non-fatal
  }

  // 5e. Seed default users if the database is empty
  try {
    const userCount = await queryOne("SELECT COUNT(*) as cnt FROM users");
    const count = parseInt(userCount.cnt || userCount.count || '0');
    if (count === 0) {
      console.log('[STARTUP] No users found — running seed...');
      const seed = require('./db/seed');
      await seed();
      console.log('[STARTUP] Seed complete. Login: admin@recrm.com / Admin@123');
    } else {
      console.log(`[STARTUP] Database ready — ${count} user(s) found.`);
    }
  } catch (err) {
    console.error('[STARTUP] Seed warning:', err.message);
    // Non-fatal
  }

  // 5f. Start push notification cron (optional — never crashes the app)
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    try {
      const { startNotificationCron } = require('./services/notifications');
      startNotificationCron();
      console.log('[STARTUP] Push notification cron started.');
    } catch (err) {
      console.warn('[STARTUP] Push notification cron failed to start (non-fatal):', err.message);
    }
  } else {
    console.log('[STARTUP] VAPID keys not set — push notifications disabled (app still works).');
  }

  // 5g. Start the HTTP server
  app.listen(PORT, () => {
    console.log('');
    console.log('╔══════════════════════════════════════════════════════════╗');
    console.log(`║   LeadsLMS is running on port ${String(PORT).padEnd(28)}║`);
    console.log('╚══════════════════════════════════════════════════════════╝');
    console.log('');
  });
}

startup().catch(err => {
  console.error('[STARTUP] Unexpected error:', err.message);
  process.exit(1);
});
