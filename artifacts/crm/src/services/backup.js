const fs = require('fs');
const path = require('path');
const { query, execute, getPool } = require('../db/connection');

const BACKUP_DIR = path.join(__dirname, '..', '..', 'backups');

function ensureBackupDir() {
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }
  // Protect from public web access (Apache-based hosts like Hostinger)
  const ht = path.join(BACKUP_DIR, '.htaccess');
  if (!fs.existsSync(ht)) {
    fs.writeFileSync(ht, 'Order Deny,Allow\nDeny from all\n');
  }
}

function isPostgresMode() {
  return process.env.DB_CLIENT === 'pg' || (!process.env.DB_HOST && !!process.env.PGHOST);
}

function timestampForFilename() {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
}

function escapeValue(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (v instanceof Date) {
    const pad = n => String(n).padStart(2, '0');
    return `'${v.getUTCFullYear()}-${pad(v.getUTCMonth()+1)}-${pad(v.getUTCDate())} ${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}:${pad(v.getUTCSeconds())}'`;
  }
  if (Buffer.isBuffer(v)) {
    return `0x${v.toString('hex')}`;
  }
  // string — escape single quotes, backslashes, nulls
  const s = String(v)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\x00/g, '\\0');
  return `'${s}'`;
}

async function listAllTables() {
  if (isPostgresMode()) {
    const rows = await query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY table_name"
    );
    return rows.map(r => r.table_name);
  }
  const rows = await query(
    "SELECT table_name AS table_name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type='BASE TABLE' ORDER BY table_name"
  );
  return rows.map(r => r.table_name || r.TABLE_NAME);
}

async function dumpTableMysql(tableName) {
  let sql = '';
  // CREATE TABLE statement
  const createRows = await query(`SHOW CREATE TABLE \`${tableName}\``);
  const createKey = Object.keys(createRows[0]).find(k => k.toLowerCase().includes('create'));
  const createSql = createRows[0][createKey];

  sql += `\n-- ----------------------------------------\n`;
  sql += `-- Table: ${tableName}\n`;
  sql += `-- ----------------------------------------\n`;
  sql += `DROP TABLE IF EXISTS \`${tableName}\`;\n`;
  sql += createSql + ';\n\n';

  // Data
  const rows = await query(`SELECT * FROM \`${tableName}\``);
  if (rows.length === 0) return sql;

  const columns = Object.keys(rows[0]).map(c => `\`${c}\``).join(', ');

  // Batch in chunks of 100 rows per INSERT
  const CHUNK = 100;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    const valueRows = chunk.map(r => {
      const vals = Object.values(r).map(escapeValue).join(', ');
      return `(${vals})`;
    }).join(',\n');
    sql += `INSERT INTO \`${tableName}\` (${columns}) VALUES\n${valueRows};\n`;
  }
  return sql + '\n';
}

async function createBackup({ createdBy = 'admin', reason = 'manual', appVersion = null } = {}) {
  ensureBackupDir();

  if (isPostgresMode()) {
    throw new Error('Backup is only supported on MySQL (production). This appears to be a PostgreSQL development environment.');
  }

  const filename = `leadslms_backup_${timestampForFilename()}.sql`;
  const filepath = path.join(BACKUP_DIR, filename);

  let sql = '';
  sql += `-- LeadsLMS Database Backup\n`;
  sql += `-- Created: ${new Date().toISOString()}\n`;
  sql += `-- App Version: ${appVersion || 'unknown'}\n`;
  sql += `-- Reason: ${reason}\n\n`;
  sql += `SET FOREIGN_KEY_CHECKS=0;\n`;
  sql += `SET SQL_MODE='NO_AUTO_VALUE_ON_ZERO';\n\n`;

  const tables = await listAllTables();
  for (const t of tables) {
    try {
      sql += await dumpTableMysql(t);
    } catch (e) {
      sql += `-- ERROR dumping ${t}: ${e.message}\n`;
    }
  }

  sql += `\nSET FOREIGN_KEY_CHECKS=1;\n`;
  fs.writeFileSync(filepath, sql, 'utf8');

  const stats = fs.statSync(filepath);
  await execute(
    'INSERT INTO system_backups (filename, file_size, created_by, reason, app_version) VALUES (?, ?, ?, ?, ?)',
    [filename, stats.size, createdBy, reason, appVersion]
  );

  return { filename, filepath, size: stats.size };
}

async function listBackups() {
  ensureBackupDir();
  try {
    const rows = await query(
      'SELECT id, filename, file_size, created_by, reason, app_version, created_at FROM system_backups ORDER BY created_at DESC'
    );
    return rows.map(r => ({
      ...r,
      file_size_kb: Math.round((r.file_size || 0) / 1024),
      exists_on_disk: fs.existsSync(path.join(BACKUP_DIR, r.filename)),
    }));
  } catch (e) {
    return [];
  }
}

function backupFilePath(filename) {
  // Hardened path safety — no slashes or .. allowed
  if (!filename || filename.includes('/') || filename.includes('\\') || filename.includes('..')) {
    throw new Error('Invalid backup filename');
  }
  return path.join(BACKUP_DIR, filename);
}

async function deleteBackup(id) {
  const rows = await query('SELECT filename FROM system_backups WHERE id = ?', [id]);
  if (rows.length === 0) throw new Error('Backup not found');
  const fp = backupFilePath(rows[0].filename);
  if (fs.existsSync(fp)) fs.unlinkSync(fp);
  await execute('DELETE FROM system_backups WHERE id = ?', [id]);
}

async function restoreFromFile(filepath) {
  if (isPostgresMode()) {
    throw new Error('Restore is only supported on MySQL (production).');
  }
  const sql = fs.readFileSync(filepath, 'utf8');
  // Split on ';' but keep multi-row INSERT statements together.
  // Strategy: simple semicolon split — comments are stripped beforehand.
  const lines = sql.split('\n').filter(l => !l.trim().startsWith('--'));
  const cleaned = lines.join('\n');
  const statements = cleaned.split(/;\s*\n/).map(s => s.trim()).filter(s => s.length > 0);

  let executed = 0;
  for (const stmt of statements) {
    if (!stmt) continue;
    try {
      await execute(stmt);
      executed++;
    } catch (e) {
      throw new Error(`Failed at statement #${executed + 1}: ${e.message}`);
    }
  }
  return { executed };
}

async function getLastBackup() {
  try {
    const rows = await query(
      'SELECT filename, created_at, file_size FROM system_backups ORDER BY created_at DESC LIMIT 1'
    );
    return rows[0] || null;
  } catch (e) {
    return null;
  }
}

async function getBackupCount() {
  try {
    const rows = await query('SELECT COUNT(*) AS cnt FROM system_backups');
    return parseInt(rows[0].cnt || rows[0].count || 0);
  } catch (e) {
    return 0;
  }
}

module.exports = {
  createBackup,
  listBackups,
  deleteBackup,
  restoreFromFile,
  backupFilePath,
  getLastBackup,
  getBackupCount,
  BACKUP_DIR,
};
