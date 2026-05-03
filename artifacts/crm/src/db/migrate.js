const fs = require('fs');
const path = require('path');
const { query, execute } = require('./connection');

const MIGRATIONS_DIR = path.join(__dirname, '..', '..', 'migrations');

function isPostgresMode() {
  return process.env.DB_CLIENT === 'pg' || (!process.env.DB_HOST && !!process.env.PGHOST);
}

// Convert MySQL CREATE TABLE syntax to a PG-friendly best-effort version.
// Used only in dev (Replit). Production runs MySQL natively.
function toPgFlavor(sql) {
  let out = sql
    .replace(/INT UNSIGNED AUTO_INCREMENT/gi, 'SERIAL')
    .replace(/BIGINT UNSIGNED/gi, 'BIGINT')
    .replace(/INT UNSIGNED/gi, 'INTEGER')
    .replace(/TINYINT\(1\)/gi, 'SMALLINT')
    .replace(/ENGINE=InnoDB[^;]*/gi, '')
    .replace(/DEFAULT CHARSET=[^\s;]+/gi, '')
    .replace(/COLLATE=[^\s;]+/gi, '')
    .replace(/ON UPDATE CURRENT_TIMESTAMP/gi, '')
    .replace(/,?\s*INDEX\s+\w+\s*\([^)]+\)/gi, '');
  // Clean up trailing commas before closing parens (left over after stripping INDEX clauses)
  out = out.replace(/,(\s*\))/g, '$1');
  return out;
}

async function ensureMigrationsTable() {
  const isPg = isPostgresMode();
  if (isPg) {
    await execute(`
      CREATE TABLE IF NOT EXISTS system_migrations (
        id SERIAL PRIMARY KEY,
        filename VARCHAR(255) NOT NULL UNIQUE,
        applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        applied_by VARCHAR(100) DEFAULT 'system'
      )
    `);
  } else {
    await execute(`
      CREATE TABLE IF NOT EXISTS system_migrations (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        filename VARCHAR(255) NOT NULL UNIQUE,
        applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        applied_by VARCHAR(100) DEFAULT 'system'
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  }
}

async function listMigrationFiles() {
  if (!fs.existsSync(MIGRATIONS_DIR)) return [];
  return fs.readdirSync(MIGRATIONS_DIR)
    .filter(f => f.endsWith('.sql'))
    .sort();
}

async function listAppliedMigrations() {
  try {
    await ensureMigrationsTable();
    const rows = await query('SELECT filename FROM system_migrations ORDER BY filename');
    return rows.map(r => r.filename);
  } catch (e) {
    return [];
  }
}

async function getPendingMigrations() {
  await ensureMigrationsTable();
  const all = await listMigrationFiles();
  const applied = await listAppliedMigrations();
  const appliedSet = new Set(applied);
  return all.filter(f => !appliedSet.has(f));
}

function splitStatements(sql) {
  // Strip line comments and split on semicolons, ignoring empty pieces.
  const cleaned = sql
    .split('\n')
    .filter(line => !line.trim().startsWith('--'))
    .join('\n');
  return cleaned.split(';').map(s => s.trim()).filter(s => s.length > 0);
}

async function applyMigration(filename, appliedBy = 'system') {
  const filePath = path.join(MIGRATIONS_DIR, filename);
  let sql = fs.readFileSync(filePath, 'utf8');
  if (isPostgresMode()) sql = toPgFlavor(sql);

  const statements = splitStatements(sql);
  for (const stmt of statements) {
    await execute(stmt);
  }
  await execute(
    'INSERT INTO system_migrations (filename, applied_by) VALUES (?, ?)',
    [filename, appliedBy]
  );
}

async function runPendingMigrations(appliedBy = 'system') {
  await ensureMigrationsTable();
  const pending = await getPendingMigrations();
  const results = [];
  for (const f of pending) {
    try {
      await applyMigration(f, appliedBy);
      results.push({ filename: f, status: 'success' });
      console.log('[MIGRATE] Applied:', f);
    } catch (e) {
      results.push({ filename: f, status: 'failed', error: e.message });
      console.error('[MIGRATE] Failed:', f, e.message);
      break; // stop on first failure
    }
  }
  return results;
}

module.exports = {
  ensureMigrationsTable,
  listMigrationFiles,
  listAppliedMigrations,
  getPendingMigrations,
  runPendingMigrations,
  applyMigration,
};
