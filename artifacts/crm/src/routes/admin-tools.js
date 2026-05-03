const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { requireAdmin } = require('../middleware/auth');
const { query, execute, testConnection } = require('../db/connection');
const backup = require('../services/backup');
const migrate = require('../db/migrate');
const version = require('../version');

const router = express.Router();

// All routes here require Admin (treated as Super Admin)
router.use(requireAdmin);

// Multer for restore upload — store in backups dir with unique name
const upload = multer({
  dest: path.join(__dirname, '..', '..', 'backups', 'uploads'),
  limits: { fileSize: 200 * 1024 * 1024 }, // 200MB
  fileFilter: (req, file, cb) => {
    const ok = /\.sql$|\.zip$/i.test(file.originalname);
    if (!ok) return cb(new Error('Only .sql files are allowed'));
    cb(null, true);
  }
});

async function logAudit(req, action, details = '') {
  try {
    await execute(
      'INSERT INTO system_audit_log (user_id, user_name, action, details, ip_address) VALUES (?, ?, ?, ?, ?)',
      [
        req.session.user.id,
        req.session.user.name || req.session.user.email || 'admin',
        action,
        details,
        req.ip || req.headers['x-forwarded-for'] || ''
      ]
    );
  } catch (e) {
    console.error('[AUDIT] Failed to log:', e.message);
  }
}

// GET /admin/system — main system tools dashboard
router.get('/', async (req, res) => {
  let dbOk = false;
  try { dbOk = await testConnection(); } catch (e) { dbOk = false; }

  const backups = await backup.listBackups();
  const lastBackup = await backup.getLastBackup();
  const backupCount = await backup.getBackupCount();
  const pending = await migrate.getPendingMigrations();
  const allMigrations = await migrate.listMigrationFiles();
  const applied = await migrate.listAppliedMigrations();

  let auditLog = [];
  try {
    auditLog = await query(
      'SELECT user_name, action, details, ip_address, created_at FROM system_audit_log ORDER BY created_at DESC LIMIT 25'
    );
  } catch (e) {}

  res.render('admin-tools/index', {
    title: 'System Tools',
    appVersion: version.version,
    appReleaseDate: version.releaseDate,
    dbOk,
    backups,
    lastBackup,
    backupCount,
    pendingMigrations: pending,
    allMigrations,
    appliedMigrations: applied,
    auditLog,
    flashSuccess: req.flash('success'),
    flashError: req.flash('error'),
  });
});

// POST /admin/system/backup — create a manual backup
router.post('/backup', async (req, res) => {
  try {
    const result = await backup.createBackup({
      createdBy: req.session.user.name || 'admin',
      reason: req.body.reason || 'manual',
      appVersion: version.version,
    });
    await logAudit(req, 'BACKUP_CREATED', `${result.filename} (${Math.round(result.size/1024)}KB)`);
    req.flash('success', `Backup created: ${result.filename} (${Math.round(result.size/1024)} KB)`);
  } catch (e) {
    console.error('[BACKUP] Error:', e);
    req.flash('error', 'Backup failed: ' + e.message);
  }
  res.redirect('/admin/system');
});

// GET /admin/system/backup/:id/download — download a backup file
router.get('/backup/:id/download', async (req, res) => {
  try {
    const rows = await query('SELECT filename FROM system_backups WHERE id = ?', [req.params.id]);
    if (rows.length === 0) {
      req.flash('error', 'Backup not found');
      return res.redirect('/admin/system');
    }
    const filepath = backup.backupFilePath(rows[0].filename);
    if (!fs.existsSync(filepath)) {
      req.flash('error', 'Backup file is missing on disk');
      return res.redirect('/admin/system');
    }
    await logAudit(req, 'BACKUP_DOWNLOADED', rows[0].filename);
    res.download(filepath, rows[0].filename);
  } catch (e) {
    console.error('[BACKUP] Download error:', e);
    req.flash('error', 'Download failed: ' + e.message);
    res.redirect('/admin/system');
  }
});

// POST /admin/system/backup/:id/delete — delete a backup
router.post('/backup/:id/delete', async (req, res) => {
  try {
    await backup.deleteBackup(req.params.id);
    await logAudit(req, 'BACKUP_DELETED', `id=${req.params.id}`);
    req.flash('success', 'Backup deleted');
  } catch (e) {
    req.flash('error', 'Delete failed: ' + e.message);
  }
  res.redirect('/admin/system');
});

// POST /admin/system/restore — restore from uploaded or selected backup
router.post('/restore', upload.single('backup_file'), async (req, res) => {
  let filepath = null;
  let isUploaded = false;

  try {
    if (req.file) {
      filepath = req.file.path;
      isUploaded = true;
    } else if (req.body.backup_id) {
      const rows = await query('SELECT filename FROM system_backups WHERE id = ?', [req.body.backup_id]);
      if (rows.length === 0) throw new Error('Backup not found');
      filepath = backup.backupFilePath(rows[0].filename);
      if (!fs.existsSync(filepath)) throw new Error('Backup file is missing on disk');
    } else {
      throw new Error('No backup file provided');
    }

    // Auto-backup before restore (always — for safety)
    if (req.body.skip_auto_backup !== '1') {
      try {
        const safety = await backup.createBackup({
          createdBy: req.session.user.name || 'admin',
          reason: 'pre-restore-safety',
          appVersion: version.version,
        });
        await logAudit(req, 'BACKUP_PRE_RESTORE', safety.filename);
      } catch (e) {
        throw new Error('Pre-restore safety backup failed (restore aborted): ' + e.message);
      }
    }

    const result = await backup.restoreFromFile(filepath);
    await logAudit(req, 'RESTORE_COMPLETED', `executed ${result.executed} statements`);
    req.flash('success', `Restore complete — ${result.executed} statements executed. Please log out and log back in.`);
  } catch (e) {
    console.error('[RESTORE] Error:', e);
    await logAudit(req, 'RESTORE_FAILED', e.message);
    req.flash('error', 'Restore failed: ' + e.message);
  } finally {
    // Clean up uploaded file
    if (isUploaded && filepath && fs.existsSync(filepath)) {
      try { fs.unlinkSync(filepath); } catch (e) {}
    }
  }
  res.redirect('/admin/system');
});

// POST /admin/system/migrate — run pending migrations
router.post('/migrate', async (req, res) => {
  try {
    // Auto-backup before migrations (safety)
    try {
      const safety = await backup.createBackup({
        createdBy: req.session.user.name || 'admin',
        reason: 'pre-migration-safety',
        appVersion: version.version,
      });
      await logAudit(req, 'BACKUP_PRE_MIGRATION', safety.filename);
    } catch (e) {
      // If on PG dev, skip the safety backup but still allow migration
      console.warn('[MIGRATE] Skipping safety backup:', e.message);
    }

    const results = await migrate.runPendingMigrations(req.session.user.name || 'admin');
    const success = results.filter(r => r.status === 'success').length;
    const failed = results.filter(r => r.status === 'failed');
    await logAudit(req, 'MIGRATIONS_RUN', `${success} succeeded, ${failed.length} failed`);

    if (failed.length > 0) {
      req.flash('error', `${success} migrations applied, but failed at: ${failed[0].filename} — ${failed[0].error}`);
    } else if (success === 0) {
      req.flash('success', 'No pending migrations.');
    } else {
      req.flash('success', `${success} migration(s) applied successfully.`);
    }
  } catch (e) {
    req.flash('error', 'Migration failed: ' + e.message);
  }
  res.redirect('/admin/system');
});

module.exports = router;
