// Database connection adapter
// MySQL dialect in code; auto-adapted to PostgreSQL for Replit dev environment

const isPostgres = process.env.DB_CLIENT === 'pg' || (!process.env.DB_HOST && !!process.env.PGHOST);

let _pool;

function getPool() {
  if (_pool) return _pool;
  if (isPostgres) {
    const { Pool } = require('pg');
    const poolConfig = {
      host: process.env.PGHOST || 'helium',
      port: parseInt(process.env.PGPORT || '5432'),
      database: process.env.PGDATABASE || 'heliumdb',
      user: process.env.PGUSER || 'postgres',
      password: process.env.PGPASSWORD || 'password',
    };
    if (process.env.NODE_ENV === 'production' || process.env.PGSSLMODE) {
      poolConfig.ssl = { rejectUnauthorized: false };
    }
    _pool = new Pool(poolConfig);
    _pool._isPostgres = true;
  } else {
    const mysql = require('mysql2/promise');
    _pool = mysql.createPool({
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '3306'),
      database: process.env.DB_NAME || 'recrm',
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      waitForConnections: true,
      connectionLimit: parseInt(process.env.DB_POOL_SIZE || '25'),
      queueLimit: 0,
      timezone: '+00:00',
      enableKeepAlive: true,
      keepAliveInitialDelay: 10000,
    });
    _pool._isPostgres = false;
  }
  return _pool;
}

function adaptSql(sql) {
  if (!isPostgres) return sql;

  let isIgnore = /INSERT IGNORE INTO/i.test(sql);
  let hasOnDuplicate = /ON DUPLICATE KEY UPDATE/i.test(sql);
  let isCustomFieldInsert = /INSERT.*lead_custom_field_values/i.test(sql);

  // Replace ? with $1, $2...
  let i = 0;
  sql = sql.replace(/\?/g, () => `$${++i}`);

  // INSERT IGNORE -> INSERT + ON CONFLICT DO NOTHING at end
  sql = sql.replace(/INSERT IGNORE INTO/gi, 'INSERT INTO');

  // ON DUPLICATE KEY UPDATE col = $N or col = VALUES(col) -> ON CONFLICT DO NOTHING (generic)
  sql = sql.replace(/ON DUPLICATE KEY UPDATE\s+\w+\s*=\s*\$\d+/gi, 'ON CONFLICT DO NOTHING');
  sql = sql.replace(/ON DUPLICATE KEY UPDATE\s+\w+\s*=\s*VALUES\(\w+\)/gi, 'ON CONFLICT DO NOTHING');

  // Custom field values has a UNIQUE (lead_id, field_id) so use proper upsert
  if (isCustomFieldInsert && hasOnDuplicate) {
    sql = sql.replace(/ON CONFLICT DO NOTHING/i,
      'ON CONFLICT (lead_id, field_id) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()');
  }

  // After VALUES clause, add ON CONFLICT DO NOTHING for INSERT IGNORE
  if (isIgnore && !hasOnDuplicate) {
    sql = sql.trimEnd().replace(/;?\s*$/, '') + ' ON CONFLICT DO NOTHING';
  }

  // Date functions
  sql = sql.replace(/DATE_SUB\(([^,]+),\s*INTERVAL\s+(\d+)\s+DAY\)/gi, "($1::date - INTERVAL '$2 days')");
  sql = sql.replace(/DATE_SUB\(([^,]+),\s*INTERVAL\s+(\d+)\s+(\w+)\)/gi, "($1::date - INTERVAL '$2 $3')");
  sql = sql.replace(/DATE\(([^)]+)\)/gi, '($1)::date');

  // IF(cond, a, b) -> CASE WHEN cond THEN a ELSE b END
  sql = sql.replace(/\bIF\(([^,]+),\s*([^,]+),\s*([^)]+)\)/gi, 'CASE WHEN $1 THEN $2 ELSE $3 END');

  // MySQL string literals: "active" -> 'active'
  // (Already using single quotes in most places, skip complex transform)

  return sql;
}

async function query(sql, params = []) {
  const pool = getPool();
  const adaptedSql = adaptSql(sql);
  try {
    if (pool._isPostgres) {
      const result = await pool.query(adaptedSql, params);
      return result.rows;
    } else {
      const [rows] = await pool.execute(adaptedSql, params);
      return rows;
    }
  } catch (err) {
    console.error('DB query error:', err.message, '\nSQL:', adaptedSql, '\nParams:', params);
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
    } else {
      return await pool.execute(adaptedSql, params);
    }
  } catch (err) {
    console.error('DB execute error:', err.message, '\nSQL:', adaptedSql);
    throw err;
  }
}

module.exports = { getPool, query, queryOne, execute };
