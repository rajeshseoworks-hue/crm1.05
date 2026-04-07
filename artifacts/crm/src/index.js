require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const app = require('./app');
const { getPool, query } = require('./db/connection');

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
