// Database connection — MySQL for production (Hostinger), PostgreSQL for Replit dev
// dotenv must be loaded before this module is required.

const isPostgres = process.env.DB_CLIENT === 'pg' || (!process.env.DB_HOST && !!process.env.PGHOST);

let _pool;

function getPool() {
  if (_pool) return _pool;

  if (isPostgres) {
    const { Pool } = require('pg');
    _pool = new Pool({
      host:     process.env.PGHOST     || 'localhost',
      port:     parseInt(process.env.PGPORT || '5432'),
      database: process.env.PGDATABASE || 'postgres',
      user:     process.env.PGUSER     || 'postgres',
      password: process.env.PGPASSWORD || '',
      ssl: (process.env.NODE_ENV === 'production' || process.env.PGSSLMODE)
        ? { rejectUnauthorized: false }
        : false,
    });
    _pool._isPostgres = true;
    return _pool;
  }

  // ── MySQL (Hostinger production) ───────────────────────────────────────────
  // IMPORTANT: always use 127.0.0.1, never 'localhost'.
  // On Hostinger, 'localhost' resolves to ::1 (IPv6) which MySQL rejects.
  // 127.0.0.1 forces an IPv4 TCP connection which MySQL accepts.
  const dbHost = process.env.DB_HOST || '127.0.0.1';
  const dbPort = parseInt(process.env.DB_PORT || '3306');
  const dbName = process.env.DB_NAME;
  const dbUser = process.env.DB_USER;

  console.log('[DB] Connecting to MySQL...');
  console.log('[DB]   Host:', dbHost);
  console.log('[DB]   Port:', dbPort);
  console.log('[DB]   Database:', dbName || '(not set)');
  console.log('[DB]   User:', dbUser || '(not set)');

  const mysql = require('mysql2/promise');
  _pool = mysql.createPool({
    host:             dbHost,
    port:             dbPort,
    database:         dbName,
    user:             dbUser,
    password:         process.env.DB_PASSWORD,
    waitForConnections: true,
    connectionLimit:  parseInt(process.env.DB_POOL_SIZE || '10'),
    queueLimit:       0,
    timezone:         '+00:00',
    enableKeepAlive:  true,
    keepAliveInitialDelay: 10000,
    connectTimeout:   10000,
  });
  _pool._isPostgres = false;
  return _pool;
}

// Test that we can actually reach the database — call this at startup.
async function testConnection() {
  const pool = getPool();
  if (pool._isPostgres) {
    await pool.query('SELECT 1');
  } else {
    const conn = await pool.getConnection();
    await conn.query('SELECT 1');
    conn.release();
  }
}

function adaptSql(sql) {
  if (!isPostgres) return sql;

  const isIgnore            = /INSERT IGNORE INTO/i.test(sql);
  const hasOnDuplicate      = /ON DUPLICATE KEY UPDATE/i.test(sql);
  const isCustomFieldInsert = /INSERT.*lead_custom_field_values/i.test(sql);
  const isPushSubInsert     = /INSERT.*push_subscriptions/i.test(sql);

  let i = 0;
  sql = sql.replace(/\?/g, () => `$${++i}`);
  sql = sql.replace(/INSERT IGNORE INTO/gi, 'INSERT INTO');

  if (isPushSubInsert && hasOnDuplicate) {
    sql = sql.replace(/ON DUPLICATE KEY UPDATE[\s\S]*/gi,
      'ON CONFLICT (endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, user_id = EXCLUDED.user_id');
  } else {
    sql = sql.replace(/ON DUPLICATE KEY UPDATE\s+\w+\s*=\s*\$\d+/gi, 'ON CONFLICT DO NOTHING');
    sql = sql.replace(/ON DUPLICATE KEY UPDATE\s+\w+\s*=\s*VALUES\(\w+\)/gi, 'ON CONFLICT DO NOTHING');
  }

  if (isCustomFieldInsert && hasOnDuplicate) {
    sql = sql.replace(/ON CONFLICT DO NOTHING/i,
      'ON CONFLICT (lead_id, field_id) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()');
  }
  if (isIgnore && !hasOnDuplicate) {
    sql = sql.trimEnd().replace(/;?\s*$/, '') + ' ON CONFLICT DO NOTHING';
  }

  sql = sql.replace(/DATE_SUB\(([^,]+),\s*INTERVAL\s+(\d+)\s+DAY\)/gi, "($1::date - INTERVAL '$2 days')");
  sql = sql.replace(/DATE_SUB\(([^,]+),\s*INTERVAL\s+(\d+)\s+(\w+)\)/gi, "($1::date - INTERVAL '$2 $3')");
  sql = sql.replace(/DATE\(([^)]+)\)/gi, '($1)::date');
  sql = sql.replace(/\bIF\(([^,]+),\s*([^,]+),\s*([^)]+)\)/gi, 'CASE WHEN $1 THEN $2 ELSE $3 END');

  return sql;
}

async function query(sql, params = []) {
  const pool = getPool();
  const adaptedSql = adaptSql(sql);
  try {
    if (pool._isPostgres) {
      const result = await pool.query(adaptedSql, params);
      return result.rows;
    }
    const [rows] = await pool.execute(adaptedSql, params);
    return rows;
  } catch (err) {
    console.error('[DB] Query error:', err.message);
    console.error('[DB] SQL:', adaptedSql.substring(0, 200));
    throw err;
  }
}

async function queryOne(sql, params = []) {
  const rows = await query(sql, params);
  return rows[0] || null;
}

async function execute(sql, params = []) {
  const pool = getPool();
  const adaptedSql = adaptSql(sql);
  try {
    if (pool._isPostgres) {
      let pgSql = adaptedSql;
      if (/^\s*INSERT/i.test(pgSql) && !/RETURNING/i.test(pgSql)) {
        pgSql = pgSql.trimEnd().replace(/;?\s*$/, '') + ' RETURNING id';
      }
      const result = await pool.query(pgSql, params);
      const insertId = result.rows && result.rows[0] ? result.rows[0].id : null;
      return [{ insertId, affectedRows: result.rowCount }];
    }
    return await pool.execute(adaptedSql, params);
  } catch (err) {
    console.error('[DB] Execute error:', err.message);
    throw err;
  }
}

module.exports = { getPool, testConnection, query, queryOne, execute };
