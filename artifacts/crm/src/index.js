require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const app = require('./app');
const { getPool, query, queryOne, execute } = require('./db/connection');

const PORT = process.env.PORT || 3000;

function tableExists(name) {
  return query(
    "SELECT COUNT(*) as cnt FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?",
    [name]
  ).then(rows => parseInt(rows[0].cnt || rows[0].count || '0') > 0);
}

async function ensureMysqlTables() {
  if (!(await tableExists('whatsapp_templates'))) {
    console.log('Creating whatsapp_templates...');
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
    console.log('Creating integrations tables...');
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
    console.log('Integrations tables created.');
  }

  if (!(await tableExists('lead_staff_tracks'))) {
    console.log('Creating lead_staff_tracks tables...');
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
    console.log('lead_staff_tracks tables created.');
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
    console.log('push_subscriptions table created.');
  }

  const checkCol = (tbl, col) => query(
    "SELECT COUNT(*) as cnt FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?",
    [tbl, col]
  ).then(r => parseInt(r[0].cnt || '0') > 0);

  if (!(await checkCol('leads', 'followup_notified'))) {
    await query("ALTER TABLE leads ADD COLUMN followup_notified TINYINT(1) NOT NULL DEFAULT 0");
  }
  if (!(await checkCol('lead_staff_tracks', 'followup_notified'))) {
    await query("ALTER TABLE lead_staff_tracks ADD COLUMN followup_notified TINYINT(1) NOT NULL DEFAULT 0");
  }
}

async function ensurePostgresTables() {
  const pool = getPool();

  const wtCheck = await query(
    "SELECT COUNT(*) as cnt FROM information_schema.tables WHERE table_name = 'whatsapp_templates'"
  );
  if (parseInt(wtCheck[0].cnt || '0') === 0) {
    await pool.query(`
      CREATE TABLE whatsapp_templates (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name VARCHAR(100) NOT NULL,
        body TEXT NOT NULL,
        is_active BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
  }

  const intCheck = await query(
    "SELECT COUNT(*) as cnt FROM information_schema.tables WHERE table_name = 'integrations'"
  );
  if (parseInt(intCheck[0].cnt || '0') === 0) {
    await pool.query(`
      CREATE TABLE integrations (
        id SERIAL PRIMARY KEY,
        source_key VARCHAR(50) NOT NULL UNIQUE,
        source_name VARCHAR(100) NOT NULL,
        status VARCHAR(20) DEFAULT 'not_connected',
        api_key VARCHAR(100),
        settings TEXT DEFAULT '{}',
        last_sync_at TIMESTAMP,
        last_error TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`
      CREATE TABLE integration_mappings (
        id SERIAL PRIMARY KEY,
        integration_id INTEGER NOT NULL REFERENCES integrations(id) ON DELETE CASCADE,
        external_ref VARCHAR(255) NOT NULL,
        project_id INTEGER REFERENCES projects(id),
        default_status VARCHAR(50) DEFAULT 'New Lead',
        default_assigned_to INTEGER REFERENCES users(id),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`
      CREATE TABLE integration_logs (
        id SERIAL PRIMARY KEY,
        integration_id INTEGER NOT NULL REFERENCES integrations(id) ON DELETE CASCADE,
        event_type VARCHAR(50) NOT NULL,
        status VARCHAR(20) NOT NULL,
        payload TEXT,
        error_message TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
  }

  const trackCheck = await query(
    "SELECT COUNT(*) as cnt FROM information_schema.tables WHERE table_name = 'lead_staff_tracks'"
  );
  if (parseInt(trackCheck[0].cnt || '0') === 0) {
    await pool.query(`
      CREATE TABLE lead_staff_tracks (
        id SERIAL PRIMARY KEY,
        lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
        staff_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        assigned_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        status VARCHAR(50) DEFAULT 'New Lead',
        last_remark TEXT,
        next_followup_date DATE,
        next_followup_time TIME,
        visit_status VARCHAR(20),
        visit_date DATE,
        visit_time TIME,
        visit_owner VARCHAR(100),
        visited_by VARCHAR(100),
        visit_feedback TEXT,
        first_actioned_at TIMESTAMP,
        assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(lead_id, staff_id)
      )
    `);
    await pool.query(`
      CREATE TABLE lead_track_logs (
        id SERIAL PRIMARY KEY,
        lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
        staff_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        action VARCHAR(100) NOT NULL,
        description TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_lst_staff ON lead_staff_tracks(staff_id)`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_lst_lead ON lead_staff_tracks(lead_id)`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_ltl_lead ON lead_track_logs(lead_id)`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_ltl_staff ON lead_track_logs(staff_id)`);
  }

  const psCheck = await query("SELECT COUNT(*) as cnt FROM information_schema.tables WHERE table_name = 'push_subscriptions'");
  if (parseInt(psCheck[0].cnt || '0') === 0) {
    await pool.query(`
      CREATE TABLE push_subscriptions (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        endpoint TEXT NOT NULL UNIQUE,
        p256dh VARCHAR(500) NOT NULL,
        auth VARCHAR(500) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
  }

  await pool.query(`ALTER TABLE leads ADD COLUMN IF NOT EXISTS followup_notified BOOLEAN DEFAULT FALSE`);
  await pool.query(`ALTER TABLE lead_staff_tracks ADD COLUMN IF NOT EXISTS followup_notified BOOLEAN DEFAULT FALSE`);
}

async function initDb() {
  try {
    const pool = getPool();
    const isPostgres = pool._isPostgres;

    const userCheck = await query(
      "SELECT COUNT(*) as cnt FROM information_schema.tables WHERE table_name = 'users'"
    );
    const usersTableExists = parseInt(userCheck[0].cnt || userCheck[0].count || '0') > 0;

    if (!usersTableExists) {
      console.log('No tables found. Please import schema.sql into your MySQL database first, then restart.');
      console.log('See HOSTINGER_SETUP.md for step-by-step instructions.');
      if (!isPostgres) {
        process.exit(1);
      }
    }

    if (isPostgres) {
      await ensurePostgresTables();
    } else {
      await ensureMysqlTables();
    }

    const integrationSources = ['Facebook Lead Ads', '99acres', 'MagicBricks', 'Housing', 'WhatsApp Business API'];
    for (const src of integrationSources) {
      const exists = await queryOne('SELECT id FROM lead_sources WHERE name = ?', [src]);
      if (!exists) {
        await execute("INSERT INTO lead_sources (name, status) VALUES (?, 'active')", [src]);
      }
    }

    const userCount = await queryOne("SELECT COUNT(*) as cnt FROM users");
    const count = parseInt(userCount.cnt || userCount.count || '0');
    if (count === 0) {
      console.log('No users found — running seed...');
      const seed = require('./db/seed');
      await seed();
      console.log('Seed complete.');
    } else {
      console.log(`Database ready (${count} users found).`);
    }
  } catch (err) {
    console.error('DB init error:', err.message);
    if (process.env.NODE_ENV === 'production') {
      console.error('Fatal database error in production. Exiting.');
      process.exit(1);
    }
  }
}

initDb().then(() => {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    const { startNotificationCron } = require('./services/notifications');
    startNotificationCron();
  } else {
    console.warn('VAPID keys not set — push notifications disabled.');
  }
  app.listen(PORT, () => {
    console.log(`LeadsLMS running on port ${PORT}`);
  });
});
