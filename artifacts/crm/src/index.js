require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const app = require('./app');
const { getPool, query, queryOne, execute } = require('./db/connection');

const PORT = process.env.PORT || 3000;

async function initDb() {
  try {
    const pool = getPool();
    const tableCheck = await query(
      "SELECT COUNT(*) as cnt FROM information_schema.tables WHERE table_name = 'users'"
    );
    const tableCount = parseInt(tableCheck[0].cnt || tableCheck[0].count || '0');
    if (tableCount === 0) {
      console.log('No tables found — running schema...');
      const schemaFile = path.join(__dirname, '..', 'schema_pg.sql');
      if (fs.existsSync(schemaFile)) {
        const schemaSql = fs.readFileSync(schemaFile, 'utf8');
        if (pool._isPostgres) {
          await pool.query(schemaSql);
        }
        console.log('Schema created.');
      }
    }
    const wtCheck = await query(
      "SELECT COUNT(*) as cnt FROM information_schema.tables WHERE table_name = 'whatsapp_templates'"
    );
    if (parseInt(wtCheck[0].cnt || wtCheck[0].count || '0') === 0) {
      console.log('Creating whatsapp_templates table...');
      await query(`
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
      console.log('whatsapp_templates table created.');
    }

    const intCheck = await query(
      "SELECT COUNT(*) as cnt FROM information_schema.tables WHERE table_name = 'integrations'"
    );
    if (parseInt(intCheck[0].cnt || intCheck[0].count || '0') === 0) {
      console.log('Creating integrations tables...');
      await query(`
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
      await query(`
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
      await query(`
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
      console.log('Integrations tables created.');
    }

    const integrationSources = ['Facebook Lead Ads', '99acres', 'MagicBricks', 'Housing', 'WhatsApp Business API'];
    for (const src of integrationSources) {
      const exists = await queryOne('SELECT id FROM lead_sources WHERE name = ?', [src]);
      if (!exists) {
        await execute("INSERT INTO lead_sources (name, status) VALUES (?, 'active')", [src]);
      }
    }

    const userCheck = await query("SELECT COUNT(*) as cnt FROM users");
    const userCount = parseInt(userCheck[0].cnt || userCheck[0].count || '0');
    if (userCount === 0) {
      console.log('No users found — running seed...');
      const seed = require('./db/seed');
      await seed();
      console.log('Seed complete.');
    } else {
      console.log(`Database ready (${userCount} users found).`);
    }
  } catch (err) {
    console.error('DB init error:', err.message);
  }
}

initDb().then(() => {
  app.listen(PORT, () => {
    console.log(`CRM running on port ${PORT}`);
  });
});
