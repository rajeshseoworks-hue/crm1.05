const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { parse } = require('csv-parse/sync');
const XLSX = require('xlsx');
const { requireAuth } = require('../middleware/auth');
const { query, queryOne, execute } = require('../db/connection');
const { sendCapiEventAsync } = require('../lib/capi');

function isInterestedStatus(s) {
  if (!s) return false;
  const x = String(s).toLowerCase();
  return x.includes('interest');
}
function isVisitPlannedStatus(s) {
  if (!s) return false;
  const x = String(s).toLowerCase();
  return x === 'visit planned' || (x.includes('visit') && x.includes('plan'));
}

const upload = multer({
  dest: path.join(__dirname, '..', '..', 'tmp', 'uploads'),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (['.csv', '.xlsx', '.xls'].includes(ext)) cb(null, true);
    else cb(new Error('Only CSV and Excel files are allowed.'));
  }
});

function safeReturnUrl(url, fallback = '/leads') {
  if (!url || typeof url !== 'string') return fallback;
  if (url.length > 1000) return fallback;
  if (url.includes('://') || url.startsWith('//')) return fallback;
  if (!url.startsWith('/leads')) return fallback;
  return url;
}

function buildLeadScope(user) {
  if (user.role === 'admin') return { where: '1=1', params: [] };
  if (user.role === 'manager') {
    return {
      where: "(l.assigned_to = ? OR l.assigned_to IN (SELECT id FROM users WHERE manager_id = ? AND role = 'staff' AND status = 'active'))",
      params: [user.id, user.id]
    };
  }
  return {
    where: '(l.assigned_to = ? OR EXISTS (SELECT 1 FROM lead_staff_tracks lst WHERE lst.lead_id = l.id AND lst.staff_id = ?))',
    params: [user.id, user.id]
  };
}

async function authorizedLead(leadId, user) {
  const lead = await queryOne('SELECT l.* FROM leads l WHERE l.id = ?', [leadId]);
  if (!lead) return null;
  if (user.role === 'staff') {
    if (lead.assigned_to !== user.id) {
      const track = await queryOne('SELECT id FROM lead_staff_tracks WHERE lead_id = ? AND staff_id = ?', [leadId, user.id]);
      if (!track) return false;
    }
  }
  if (user.role === 'manager') {
    if (lead.assigned_to !== user.id) {
      const staffMember = await queryOne(
        "SELECT id FROM users WHERE id = ? AND manager_id = ? AND role = 'staff'",
        [lead.assigned_to, user.id]
      );
      if (!staffMember) return false;
    }
  }
  return lead;
}

async function validateAssignment(managerId, assignedTo) {
  if (!assignedTo) return true;
  if (parseInt(managerId) === parseInt(assignedTo)) return true;
  const user = await queryOne(
    "SELECT id FROM users WHERE id = ? AND manager_id = ? AND role = 'staff' AND status = 'active'",
    [assignedTo, managerId]
  );
  return !!user;
}

const _cache = {};
function getCached(key, ttlMs, fetcher) {
  const now = Date.now();
  if (_cache[key] && now - _cache[key].at < ttlMs) return Promise.resolve(_cache[key].val);
  return fetcher().then(val => { _cache[key] = { val, at: now }; return val; });
}
function clearCache(key) { delete _cache[key]; }

async function getActiveStatuses() {
  return getCached('statuses', 5 * 60 * 1000, () =>
    query("SELECT name, color FROM lead_statuses WHERE status = 'active' ORDER BY sort_order, id")
  );
}

async function getActiveSources() {
  return getCached('sources', 5 * 60 * 1000, () =>
    query("SELECT name FROM lead_sources WHERE status = 'active' ORDER BY name")
  );
}

function getUserProjects(user) {
  const pids = user.project_ids && user.project_ids.length ? user.project_ids : (user.project_id ? [user.project_id] : []);
  return pids;
}

async function getProjectStaff(user, projectId) {
  if (user.role === 'staff') return [];
  if (projectId) {
    if (user.role === 'admin') {
      return await query(
        `SELECT u.id, u.name, u.role FROM users u
         JOIN user_projects up ON up.user_id = u.id AND up.project_id = ?
         WHERE u.role IN ('staff','manager') AND u.status = 'active' ORDER BY u.role DESC, u.name`,
        [projectId]
      );
    } else {
      return await query(
        `SELECT u.id, u.name, u.role FROM users u
         JOIN user_projects up ON up.user_id = u.id AND up.project_id = ?
         WHERE u.status = 'active' AND (
           (u.role = 'staff' AND u.manager_id = ?) OR u.id = ?
         ) ORDER BY u.role DESC, u.name`,
        [projectId, user.id, user.id]
      );
    }
  }
  if (user.role === 'admin') {
    return await query(
      "SELECT id, name, role FROM users WHERE role IN ('staff','manager') AND status='active' ORDER BY role DESC, name"
    );
  } else {
    return await query(
      "SELECT id, name, role FROM users WHERE status='active' AND (id = ? OR (manager_id = ? AND role = 'staff')) ORDER BY role DESC, name",
      [user.id, user.id]
    );
  }
}

router.get('/custom-fields/:projectId', requireAuth, async (req, res) => {
  try {
    const fields = await query(
      "SELECT id, field_label, field_name, field_type, options FROM lead_custom_fields WHERE project_id = ? AND status = 'active' ORDER BY sort_order, id",
      [req.params.projectId]
    );
    res.json(fields);
  } catch (err) {
    res.json([]);
  }
});

router.get('/staff-for-project/:projectId', requireAuth, async (req, res) => {
  try {
    const user = req.session.user;
    const staff = await getProjectStaff(user, req.params.projectId);
    res.json(staff);
  } catch (err) {
    res.json([]);
  }
});

router.get('/', requireAuth, async (req, res) => {
  const user = req.session.user;
  const { status, project_id, assigned_to, manager_id, source, date_from, date_to, followup_type, search, page, interest_level } = req.query;
  const scope = buildLeadScope(user);
  const conditions = [scope.where];
  const params = [...scope.params];

  if (status) { conditions.push('l.status = ?'); params.push(status); }
  if (project_id) { conditions.push('l.project_id = ?'); params.push(project_id); }
  if (assigned_to && user.role !== 'staff') { conditions.push('l.assigned_to = ?'); params.push(assigned_to); }
  if (manager_id && user.role === 'admin') {
    conditions.push('l.project_id IN (SELECT project_id FROM user_projects WHERE user_id = ?)');
    params.push(manager_id);
  }
  if (source) { conditions.push('l.source = ?'); params.push(source); }
  if (date_from) { conditions.push('DATE(l.created_at) >= ?'); params.push(date_from); }
  if (date_to) { conditions.push('DATE(l.created_at) <= ?'); params.push(date_to); }
  if (search) {
    conditions.push('(l.full_name LIKE ? OR l.mobile LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }

  const today = new Date().toISOString().split('T')[0];
  const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];
  if (followup_type === 'today') { conditions.push('DATE(l.next_followup_date) = ?'); params.push(today); }
  else if (followup_type === 'due') { conditions.push('l.next_followup_date < ? AND l.next_followup_date IS NOT NULL'); params.push(today); }
  else if (followup_type === 'due_today') { conditions.push('l.next_followup_date <= ? AND l.next_followup_date IS NOT NULL'); params.push(today); }
  else if (followup_type === 'tomorrow') { conditions.push('DATE(l.next_followup_date) = ?'); params.push(tomorrow); }
  else if (followup_type === 'old') { conditions.push('l.next_followup_date < DATE_SUB(?, INTERVAL 7 DAY) AND l.next_followup_date IS NOT NULL'); params.push(today); }
  else if (followup_type === 'none') { conditions.push('l.next_followup_date IS NULL'); }
  if (interest_level) { conditions.push('l.interest_level = ?'); params.push(interest_level); }

  const whereStr = conditions.join(' AND ');
  const pageNum = Math.max(1, parseInt(page) || 1);
  const perPage = req.query.per_page;
  const showAll = perPage === 'all';
  const limit = showAll ? 999999 : ([10, 25, 50, 100].includes(parseInt(perPage)) ? parseInt(perPage) : 25);
  const offset = showAll ? 0 : (pageNum - 1) * limit;

  try {
    const countRow = await query(`SELECT COUNT(*) as cnt FROM leads l WHERE ${whereStr}`, params);
    const total = parseInt(countRow[0].cnt);
    const totalPages = Math.ceil(total / limit);

    const isStaff = user.role === 'staff';
    const staffId = Math.floor(Math.abs(parseInt(user.id) || 0));
    const trackJoin = isStaff ? `LEFT JOIN lead_staff_tracks my_track ON my_track.lead_id = l.id AND my_track.staff_id = ${staffId}` : '';
    const statusCol = isStaff ? 'COALESCE(my_track.status, l.status) as status' : 'l.status';
    const followupCol = isStaff ? 'COALESCE(my_track.next_followup_date, l.next_followup_date) as next_followup_date' : 'l.next_followup_date';
    const remarkCol = isStaff ? 'COALESCE(my_track.last_remark, l.last_remark) as last_remark' : 'l.last_remark';
    const trackCols = isStaff ? ', CASE WHEN my_track.id IS NOT NULL THEN 1 ELSE 0 END as has_track' : ', 0 as has_track';
    const multiTrackCol = !isStaff ? ', (SELECT COUNT(*) FROM lead_staff_tracks tct WHERE tct.lead_id = l.id) as track_count' : ', 0 as track_count';

    const leads = await query(`
      SELECT l.id, l.full_name, l.mobile, ${statusCol}, l.source, ${followupCol}, l.created_at,
             ${remarkCol}, l.assigned_to, p.name as project_name, u.name as assigned_name, l.interest_level
             ${trackCols} ${multiTrackCol}
      FROM leads l
      LEFT JOIN projects p ON l.project_id = p.id
      LEFT JOIN users u ON l.assigned_to = u.id
      ${trackJoin}
      WHERE ${whereStr}
      ORDER BY l.created_at DESC
      LIMIT ? OFFSET ?
    `, [...params, limit, offset]);

    let projects;
    if (user.role === 'admin') {
      projects = await query("SELECT id, name FROM projects ORDER BY name");
    } else {
      const pids = getUserProjects(user);
      if (pids.length) {
        const ph = pids.map(() => '?').join(',');
        projects = await query(`SELECT id, name FROM projects WHERE id IN (${ph}) ORDER BY name`, pids);
      } else {
        projects = [];
      }
    }

    const staffList = user.role !== 'staff' ? await query(
      user.role === 'admin'
        ? "SELECT id, name, role FROM users WHERE role IN ('staff','manager') AND status = 'active' ORDER BY role DESC, name"
        : "SELECT id, name, role FROM users WHERE status = 'active' AND (id = ? OR (manager_id = ? AND role = 'staff')) ORDER BY role DESC, name",
      user.role === 'manager' ? [user.id, user.id] : []
    ) : [];
    const managers = user.role === 'admin' ? await query("SELECT id, name FROM users WHERE role = 'manager' AND status = 'active' ORDER BY name") : [];
    const sources = await getActiveSources();
    const statuses = await getActiveStatuses();

    const filters = { per_page: perPage || '25' };
    if (status)        filters.status        = status;
    if (project_id)    filters.project_id    = project_id;
    if (assigned_to)   filters.assigned_to   = assigned_to;
    if (manager_id)    filters.manager_id    = manager_id;
    if (source)        filters.source        = source;
    if (date_from)     filters.date_from     = date_from;
    if (date_to)       filters.date_to       = date_to;
    if (followup_type) filters.followup_type = followup_type;
    if (search)        filters.search        = search;
    if (interest_level) filters.interest_level = interest_level;

    res.render('leads/index', {
      title: 'Leads',
      leads,
      projects,
      staffList,
      managers,
      sources,
      statuses,
      filters,
      pagination: { page: pageNum, totalPages: showAll ? 1 : totalPages, total, limit, showAll }
    });
  } catch (err) {
    console.error('Leads list error:', err);
    req.flash('error', 'Failed to load leads.');
    res.redirect('/dashboard');
  }
});

router.get('/import', requireAuth, async (req, res) => {
  const user = req.session.user;
  if (user.role === 'staff') {
    req.flash('error', 'You do not have permission to import leads.');
    return res.redirect('/leads');
  }

  let projects;
  if (user.role === 'admin') {
    projects = await query("SELECT id, name FROM projects WHERE status='active' ORDER BY name");
  } else {
    const pids = getUserProjects(user);
    if (pids.length) {
      const ph = pids.map(() => '?').join(',');
      projects = await query(`SELECT id, name FROM projects WHERE id IN (${ph}) AND status='active' ORDER BY name`, pids);
    } else {
      projects = [];
    }
  }

  const staffList = user.role === 'admin'
    ? await query("SELECT id, name, role FROM users WHERE role IN ('staff','manager') AND status='active' ORDER BY role DESC, name")
    : await query("SELECT id, name, role FROM users WHERE status='active' AND (id = ? OR (manager_id = ? AND role = 'staff')) ORDER BY role DESC, name", [user.id, user.id]);

  const managers = user.role === 'admin'
    ? await query("SELECT id, name FROM users WHERE role='manager' AND status='active' ORDER BY name")
    : [];

  const sources = await getActiveSources();
  const statuses = await getActiveStatuses();

  res.render('leads/import', { title: 'Import Leads', projects, staffList, managers, sources, statuses });
});

router.get('/import/sample', requireAuth, (req, res) => {
  const user = req.session.user;
  if (user.role === 'staff') return res.redirect('/leads');
  const wb = XLSX.utils.book_new();
  const sampleData = [
    { full_name: 'Rahul Sharma', mobile: '9876543210', alternate_mobile: '9123456789', city: 'Mumbai', budget: '50-70 Lac', remark: 'Interested in 3BHK' },
    { full_name: 'Priya Patel', mobile: '8765432109', alternate_mobile: '', city: 'Pune', budget: '30-40 Lac', remark: 'Looking for 2BHK' },
    { full_name: 'Amit Kumar', mobile: '7654321098', alternate_mobile: '9988776655', city: 'Delhi', budget: '80 Lac+', remark: '' }
  ];
  const ws = XLSX.utils.json_to_sheet(sampleData);
  XLSX.utils.book_append_sheet(wb, ws, 'Leads');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Disposition', 'attachment; filename="leads_import_sample.xlsx"');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.send(buf);
});

// ── Helper: read rows from uploaded file ──────────────────────────────────────
function readFileRows(filePath, ext) {
  let rows;
  if (ext === '.csv') {
    const content = fs.readFileSync(filePath, 'utf-8');
    rows = parse(content, { columns: true, skip_empty_lines: true, trim: true, relax_column_count: true, bom: true });
  } else {
    const workbook = XLSX.readFile(filePath);
    const sheetName = workbook.SheetNames[0];
    rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: '' });
  }
  // Normalise column headers: trim whitespace and collapse internal spaces.
  // This prevents invisible-character mismatches between the preview step and
  // the execute step (e.g. "Buying Purpose " ≠ "Buying Purpose").
  return rows.map(row => {
    const clean = {};
    Object.keys(row).forEach(k => {
      clean[k.trim().replace(/\s+/g, ' ')] = row[k];
    });
    return clean;
  });
}

// ── Helper: auto-match a CSV header to known aliases ─────────────────────────
function autoMatch(headers, aliases) {
  const norm = h => h.toLowerCase().trim().replace(/[\s\-]+/g, '_');
  for (const alias of aliases) {
    const idx = headers.findIndex(h => norm(h) === alias);
    if (idx >= 0) return headers[idx];
  }
  return '__skip__';
}

// ── STEP 1: Upload file → detect columns → show mapping page ─────────────────
router.post('/import/preview', requireAuth, (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (err) {
      req.flash('error', err.message || 'File upload failed.');
      return res.redirect('/leads/import');
    }
    next();
  });
}, async (req, res) => {
  const user = req.session.user;
  if (user.role === 'staff') {
    req.flash('error', 'You do not have permission to import leads.');
    return res.redirect('/leads');
  }

  if (!req.file) {
    req.flash('error', 'Please upload a file.');
    return res.redirect('/leads/import');
  }

  let { project_id, source, status, assigned_to } = req.body;
  if (!project_id || !source) {
    req.flash('error', 'Project and source are required.');
    fs.unlink(req.file.path, () => {});
    return res.redirect('/leads/import');
  }

  if (user.role === 'manager') {
    const pids = getUserProjects(user);
    if (!pids.map(Number).includes(parseInt(project_id))) {
      req.flash('error', 'You do not have access to this project.');
      fs.unlink(req.file.path, () => {});
      return res.redirect('/leads/import');
    }
  }

  try {
    const ext = path.extname(req.file.originalname).toLowerCase();
    const rows = readFileRows(req.file.path, ext);

    if (!rows.length) {
      fs.unlink(req.file.path, () => {});
      req.flash('error', 'The uploaded file contains no data rows.');
      return res.redirect('/leads/import');
    }

    const csvHeaders = Object.keys(rows[0]);
    const previewRows = rows.slice(0, 4);

    const project = await queryOne('SELECT id, name FROM projects WHERE id = ?', [project_id]);
    const customFields = await query(
      "SELECT id, field_label, field_name, field_type, options FROM lead_custom_fields WHERE project_id = ? AND status = 'active' ORDER BY sort_order, id",
      [project_id]
    );

    const autoMap = {
      full_name:        autoMatch(csvHeaders, ['full_name','name','fullname','lead_name','client_name','customer_name']),
      mobile:           autoMatch(csvHeaders, ['mobile','phone','mobile_number','phone_number','contact','mobile_no']),
      alternate_mobile: autoMatch(csvHeaders, ['alternate_mobile','alt_mobile','alternate_phone','alt_phone','other_mobile']),
      city:             autoMatch(csvHeaders, ['city','location','area','place']),
      budget:           autoMatch(csvHeaders, ['budget','budget_range','investment','price_range']),
      remark:           autoMatch(csvHeaders, ['remark','remarks','note','notes','comment','comments','description']),
    };

    for (const cf of customFields) {
      const norm = s => s.toLowerCase().trim().replace(/[\s\-]+/g, '_');
      const match = csvHeaders.find(h => norm(h) === norm(cf.field_name) || norm(h) === norm(cf.field_label));
      cf.autoMatch = match || '__skip__';
      cf.optionsList = cf.options ? cf.options.split(',').map(o => o.trim()).filter(Boolean) : [];
    }

    req.session.importFile = {
      path: req.file.path,
      ext,
      originalname: req.file.originalname,
    };

    res.render('leads/import-map', {
      title: 'Import Leads — Map Columns',
      project,
      project_id,
      source,
      status,
      assigned_to,
      csvHeaders,
      previewRows,
      totalRows: rows.length,
      customFields,
      autoMap,
    });
  } catch (err) {
    console.error('Import preview error:', err);
    fs.unlink(req.file.path, () => {});
    req.flash('error', 'Failed to read the file. Please check the format and try again.');
    res.redirect('/leads/import');
  }
});

// ── STEP 2: Execute import using the mapping ──────────────────────────────────
router.post('/import/execute', requireAuth, async (req, res) => {
  const user = req.session.user;
  if (user.role === 'staff') {
    req.flash('error', 'You do not have permission to import leads.');
    return res.redirect('/leads');
  }

  const fileInfo = req.session.importFile;
  if (!fileInfo || !fileInfo.path) {
    req.flash('error', 'Import session expired. Please start over.');
    return res.redirect('/leads/import');
  }

  delete req.session.importFile;

  const { project_id, source, status, assigned_to } = req.body;
  const map = req.body.map || {};
  // Custom field mappings use flat keys (cf_ID / cf_fixed_ID) to avoid
  // qs parsing numeric bracket keys as array indices.
  const body = req.body;

  if (!project_id || !source) {
    fs.unlink(fileInfo.path, () => {});
    req.flash('error', 'Project and source are required.');
    return res.redirect('/leads/import');
  }

  if (!map.full_name || map.full_name === '__skip__' || !map.mobile || map.mobile === '__skip__') {
    fs.unlink(fileInfo.path, () => {});
    req.flash('error', 'You must map the "Full Name" and "Mobile" columns.');
    return res.redirect('/leads/import');
  }

  let actualAssignedTo = null;
  if (assigned_to) {
    if (assigned_to.startsWith('manager_')) {
      actualAssignedTo = parseInt(assigned_to.replace('manager_', ''));
    } else {
      actualAssignedTo = parseInt(assigned_to) || null;
    }
  }

  try {
    const rows = readFileRows(fileInfo.path, fileInfo.ext);
    fs.unlink(fileInfo.path, () => {});

    const customFields = await query(
      "SELECT id, field_name FROM lead_custom_fields WHERE project_id = ? AND status = 'active'",
      [project_id]
    );

    // v1.0.3 — duplicate control toggles
    const allowDuplicates = body.allow_duplicates === '1' || body.allow_duplicates === 'on';
    const updateExisting = body.update_existing === '1' || body.update_existing === 'on';

    let imported = 0;
    let skipped = 0;                  // legacy combined skip counter (kept for backward-compat msg)
    let duplicatesSkipped = 0;
    let duplicatesUpdated = 0;
    let invalidRows = 0;
    let failedRows = 0;
    const errors = [];
    const newLeadIds = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];

      // Build case-insensitive key index once per row so lookups always work
      // regardless of whether the CSV/Excel header is uppercase, titlecase, etc.
      const rowKeys = Object.keys(row);
      const keyIndex = {};
      rowKeys.forEach(k => { keyIndex[k.toLowerCase().trim().replace(/\s+/g, ' ')] = k; });

      const get = col => {
        if (!col || col === '__skip__') return null;
        // 1. Exact match (fastest)
        if (row[col] !== undefined) {
          const v = String(row[col]).trim();
          return v === '' ? null : v;
        }
        // 2. Case-insensitive / whitespace-normalised match
        const normCol = col.toLowerCase().trim().replace(/\s+/g, ' ');
        const actualKey = keyIndex[normCol];
        if (actualKey !== undefined) {
          const v = String(row[actualKey]).trim();
          return v === '' ? null : v;
        }
        return null;
      };

      const fullName = get(map.full_name);
      let mobile = (get(map.mobile) || '').replace(/[^0-9+]/g, '');
      const altMobile = (get(map.alternate_mobile) || '').replace(/[^0-9+]/g, '') || null;
      const city = get(map.city);
      const budget = get(map.budget);
      const remark = get(map.remark);
      const email = (get(map.email) || '').trim() || null;

      if (!fullName || (!mobile && !email)) {
        invalidRows++; skipped++;
        if (skipped <= 5) errors.push(`Row ${i + 2}: Missing name or mobile/email`);
        continue;
      }
      if (mobile && mobile.length < 7) {
        invalidRows++; skipped++;
        if (skipped <= 5) errors.push(`Row ${i + 2}: Invalid mobile "${mobile}"`);
        continue;
      }

      // v1.0.3 — Duplicate detection (project-wise; mobile first, email fallback)
      if (!allowDuplicates) {
        let dup = null;
        if (mobile) {
          dup = await queryOne('SELECT id FROM leads WHERE mobile = ? AND project_id = ? LIMIT 1', [mobile, project_id]);
        }
        if (!dup && email) {
          dup = await queryOne('SELECT id FROM leads WHERE email = ? AND project_id = ? LIMIT 1', [email, project_id]).catch(() => null);
        }
        if (dup) {
          if (updateExisting) {
            // Safe-only update: source/assigned (if mapped); never overwrite remarks/status/follow-up
            try {
              if (actualAssignedTo) {
                await execute('UPDATE leads SET source = COALESCE(?, source), assigned_to = COALESCE(?, assigned_to), updated_at = NOW() WHERE id = ?',
                  [source || null, actualAssignedTo, dup.id]);
              } else {
                await execute('UPDATE leads SET source = COALESCE(?, source), updated_at = NOW() WHERE id = ?',
                  [source || null, dup.id]);
              }
              await logActivity(dup.id, user.id, 'Lead Imported (Updated)', `Safe-update from import by ${user.name}`);
              duplicatesUpdated++;
            } catch (_) { duplicatesSkipped++; }
          } else {
            duplicatesSkipped++; skipped++;
          }
          continue;
        }
      }

      try {
        // Note: insert email column only if it exists. Try with email first; fall back if column missing.
        let leadId = null;
        try {
          const [result] = await execute(
            'INSERT INTO leads (full_name, mobile, alternate_mobile, email, project_id, source, assigned_to, status, last_remark, city, budget) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
            [fullName, mobile, altMobile, email, project_id, source, actualAssignedTo, status || 'New Lead', remark, city, budget]
          );
          leadId = result.insertId;
        } catch (e1) {
          if (String(e1.message).toLowerCase().includes("unknown column 'email'")) {
            const [result] = await execute(
              'INSERT INTO leads (full_name, mobile, alternate_mobile, project_id, source, assigned_to, status, last_remark, city, budget) VALUES (?,?,?,?,?,?,?,?,?,?)',
              [fullName, mobile, altMobile, project_id, source, actualAssignedTo, status || 'New Lead', remark, city, budget]
            );
            leadId = result.insertId;
          } else { throw e1; }
        }
        if (!leadId) { failedRows++; skipped++; continue; }
        newLeadIds.push({ id: leadId, full_name: fullName, mobile, email, city });

        for (const cf of customFields) {
          const colChoice = body['cf_' + cf.id];
          let cfValue = null;

          if (colChoice === '__fixed__') {
            const fixedVal = body['cf_fixed_' + cf.id];
            cfValue = fixedVal ? String(fixedVal).trim() : null;
          } else if (colChoice && colChoice !== '__skip__') {
            cfValue = get(colChoice);
          }

          if (cfValue) {
            await execute(
              'INSERT INTO lead_custom_field_values (lead_id, field_id, value) VALUES (?,?,?) ON DUPLICATE KEY UPDATE value=VALUES(value)',
              [leadId, cf.id, cfValue]
            );
          }
        }

        await logActivity(leadId, user.id, 'Lead Imported', `Imported from file by ${user.name}`);
        imported++;
      } catch (dbErr) {
        failedRows++; skipped++;
        if (skipped <= 5) errors.push(`Row ${i + 2}: ${dbErr.message.substring(0, 60)}`);
      }
    }

    // v1.0.3 — persist import job log + send CAPI Lead events for new leads
    try {
      await execute(
        `INSERT INTO import_logs (user_id, filename, project_id, total_rows, imported, duplicates_skipped, duplicates_updated, invalid_rows, failed_rows, allow_duplicates, update_existing, notes)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        [user.id, fileInfo.originalname || null, project_id, rows.length, imported, duplicatesSkipped, duplicatesUpdated, invalidRows, failedRows,
          allowDuplicates ? 1 : 0, updateExisting ? 1 : 0, errors.slice(0, 5).join(' | ').slice(0, 500)]
      );
    } catch (_) { /* table may not exist if migration not yet run */ }

    for (const l of newLeadIds) {
      sendCapiEventAsync({ eventName: 'Lead', lead: l, source: 'import' });
    }

    let msg = `Imported ${imported} | Duplicates skipped ${duplicatesSkipped}` +
      (duplicatesUpdated ? ` | Duplicates updated ${duplicatesUpdated}` : '') +
      ` | Invalid ${invalidRows} | Failed ${failedRows} | Total rows ${rows.length}`;
    if (errors.length) msg += '. Issues: ' + errors.slice(0, 3).join('; ');
    req.flash('success', msg);
    res.redirect('/leads');
  } catch (err) {
    console.error('Import execute error:', err);
    fs.unlink(fileInfo.path, () => {});
    req.flash('error', 'Failed to process the import. Please try again.');
    res.redirect('/leads/import');
  }
});

router.get('/new', requireAuth, async (req, res) => {
  const user = req.session.user;
  let projects;
  if (user.role === 'admin') {
    projects = await query("SELECT id, name FROM projects WHERE status='active' ORDER BY name");
  } else {
    const pids = getUserProjects(user);
    if (pids.length) {
      const ph = pids.map(() => '?').join(',');
      projects = await query(`SELECT id, name FROM projects WHERE id IN (${ph}) AND status='active' ORDER BY name`, pids);
    } else {
      projects = [];
    }
  }
  const staffList = [];
  const sources = await getActiveSources();
  const statuses = await getActiveStatuses();
  res.render('leads/form', { title: 'New Lead', lead: null, customFields: [], customValues: {}, projects, staffList, sources, statuses });
});

router.post('/', requireAuth, async (req, res) => {
  const user = req.session.user;
  const { full_name, mobile, alternate_mobile, source, status, next_followup_date, next_followup_time, last_remark, city, budget } = req.body;
  let { project_id, assigned_to } = req.body;

  if (!full_name || !mobile || !project_id) {
    req.flash('error', 'Name, mobile, and project are required.');
    return res.redirect('/leads/new');
  }

  if (user.role === 'manager') {
    const pids = getUserProjects(user);
    if (!pids.includes(parseInt(project_id))) {
      req.flash('error', 'You do not have access to this project.');
      return res.redirect('/leads/new');
    }
  }
  if (user.role === 'staff') {
    assigned_to = user.id;
    const pids = getUserProjects(user);
    if (pids.length && !pids.includes(parseInt(project_id))) {
      project_id = pids[0];
    }
  }
  if (user.role === 'manager' && assigned_to) {
    if (!(await validateAssignment(user.id, assigned_to))) {
      req.flash('error', 'Cannot assign lead to staff outside your team.');
      return res.redirect('/leads/new');
    }
  }

  try {
    const [result] = await execute(
      'INSERT INTO leads (full_name, mobile, alternate_mobile, project_id, source, assigned_to, status, next_followup_date, next_followup_time, last_remark, city, budget) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      [full_name.trim(), mobile.trim(), alternate_mobile || null, project_id, source || null, assigned_to || null, status || 'New Lead', next_followup_date || null, next_followup_time || null, last_remark || null, city || null, budget || null]
    );
    const leadId = result.insertId;
    await logActivity(leadId, user.id, 'Lead Created', `Lead created by ${user.name}`);
    if (assigned_to) await logActivity(leadId, user.id, 'Assigned', `Assigned to user ID ${assigned_to}`);

    const customFields = await query("SELECT id FROM lead_custom_fields WHERE project_id = ? AND status = 'active'", [project_id]);
    for (const cf of customFields) {
      const val = req.body[`cf_${cf.id}`];
      if (val !== undefined && val !== '') {
        await execute(
          'INSERT INTO lead_custom_field_values (lead_id, field_id, value) VALUES (?,?,?) ON DUPLICATE KEY UPDATE value=VALUES(value)',
          [leadId, cf.id, val]
        );
      }
    }

    sendCapiEventAsync({
      eventName: 'Lead',
      lead: { id: leadId, full_name: full_name.trim(), mobile: mobile.trim(), email: req.body.email || null, city: city || null },
      source: 'manual'
    });
    if (isInterestedStatus(status)) {
      sendCapiEventAsync({
        eventName: 'InterestedLead',
        lead: { id: leadId, full_name: full_name.trim(), mobile: mobile.trim(), email: req.body.email || null, city: city || null },
        source: 'manual'
      });
    }

    req.flash('success', 'Lead created successfully.');
    res.redirect(`/leads/${leadId}`);
  } catch (err) {
    console.error('Create lead error:', err);
    req.flash('error', 'Failed to create lead.');
    res.redirect('/leads/new');
  }
});

router.post('/bulk-action', requireAuth, async (req, res) => {
  const user = req.session.user;
  const back = safeReturnUrl(req.body.return_url, '/leads');

  if (user.role === 'staff') {
    req.flash('error', 'You do not have permission for bulk actions.');
    return res.redirect(back);
  }

  const { action, lead_ids, assigned_to: bulkAssignTo, status: bulkStatus } = req.body;
  if (!lead_ids || !action) {
    req.flash('error', 'No leads selected.');
    return res.redirect(back);
  }

  const ids = Array.isArray(lead_ids) ? lead_ids.map(id => parseInt(id)).filter(Boolean) : [parseInt(lead_ids)].filter(Boolean);
  if (!ids.length) {
    req.flash('error', 'No valid leads selected.');
    return res.redirect(back);
  }

  const scope = buildLeadScope(user);
  const ph = ids.map(() => '?').join(',');
  const allowedRows = await query(
    `SELECT id FROM leads l WHERE ${scope.where} AND l.id IN (${ph})`,
    [...scope.params, ...ids]
  );
  const allowedIds = allowedRows.map(r => r.id);
  if (!allowedIds.length) {
    req.flash('error', 'No authorized leads in selection.');
    return res.redirect(back);
  }

  const aph = allowedIds.map(() => '?').join(',');

  try {
    if (action === 'assign' && bulkAssignTo !== undefined) {
      const assignVal = bulkAssignTo === '' ? null : parseInt(bulkAssignTo);
      await execute(`UPDATE leads SET assigned_to = ? WHERE id IN (${aph})`, [assignVal, ...allowedIds]);
      for (const id of allowedIds) {
        await logActivity(id, user.id, 'Bulk Assignment', `Bulk assigned to user #${assignVal || 'Unassigned'}`);
      }
      req.flash('success', `${allowedIds.length} lead(s) reassigned.`);
    } else if (action === 'status' && bulkStatus) {
      await execute(`UPDATE leads SET status = ? WHERE id IN (${aph})`, [bulkStatus, ...allowedIds]);
      for (const id of allowedIds) {
        await logActivity(id, user.id, 'Bulk Status Change', `Status changed to "${bulkStatus}"`);
      }
      req.flash('success', `${allowedIds.length} lead(s) status updated to "${bulkStatus}".`);
    } else if (action === 'delete') {
      if (user.role !== 'admin') {
        req.flash('error', 'Only admin can delete leads.');
        return res.redirect(back);
      }
      await execute(`DELETE FROM lead_activity_logs WHERE lead_id IN (${aph})`, allowedIds);
      await execute(`DELETE FROM lead_custom_field_values WHERE lead_id IN (${aph})`, allowedIds);
      await execute(`DELETE FROM lead_visits WHERE lead_id IN (${aph})`, allowedIds);
      await execute(`DELETE FROM leads WHERE id IN (${aph})`, allowedIds);
      req.flash('success', `${allowedIds.length} lead(s) deleted.`);
    } else if (action === 'multi_track') {
      // Bulk Multi-Staff Tracks: share selected leads with one or more staff,
      // each gets an independent fresh follow-up track.
      let staffIds = req.body.multi_track_staff_ids;
      if (!staffIds) staffIds = [];
      if (!Array.isArray(staffIds)) staffIds = [staffIds];
      staffIds = staffIds.map(id => parseInt(id)).filter(Boolean);

      if (!staffIds.length) {
        req.flash('error', 'Select at least one staff member to share with.');
        return res.redirect(back);
      }

      // Validate every staffId for managers (must be in their team)
      if (user.role === 'manager') {
        for (const sid of staffIds) {
          if (!(await validateAssignment(user.id, sid))) {
            req.flash('error', 'You can only share leads with staff in your team.');
            return res.redirect(back);
          }
        }
      }

      // Look up staff names for activity log
      const sph = staffIds.map(() => '?').join(',');
      const staffRows = await query(`SELECT id, name FROM users WHERE id IN (${sph}) AND status = 'active'`, staffIds);
      const validStaffIds = staffRows.map(s => s.id);
      const staffNameMap = {};
      staffRows.forEach(s => { staffNameMap[s.id] = s.name; });

      if (!validStaffIds.length) {
        req.flash('error', 'No valid active staff selected.');
        return res.redirect(back);
      }

      let created = 0, skipped = 0, failed = 0;
      for (const leadId of allowedIds) {
        for (const staffId of validStaffIds) {
          try {
            const existing = await queryOne('SELECT id FROM lead_staff_tracks WHERE lead_id = ? AND staff_id = ?', [leadId, staffId]);
            if (existing) { skipped++; continue; }
            await execute(
              'INSERT INTO lead_staff_tracks (lead_id, staff_id, assigned_by, status) VALUES (?,?,?,?)',
              [leadId, staffId, user.id, 'New Lead']
            );
            await logActivity(leadId, user.id, 'Multi-Assigned (Bulk)', `Lead shared with ${staffNameMap[staffId]} via bulk action — independent follow-up track created.`);
            await logTrackActivity(leadId, staffId, 'Track Created', `Track created by ${user.name} via bulk share. Lead assigned for independent follow-up.`);
            created++;
          } catch (e) {
            console.error(`multi_track lead=${leadId} staff=${staffId}`, e);
            failed++;
          }
        }
      }

      const skippedIds = ids.length - allowedIds.length; // leads filtered out by permission
      let msg = `Multi-Staff Tracks: ${created} created, ${skipped} already existed (skipped)`;
      if (failed > 0) msg += `, ${failed} failed`;
      if (skippedIds > 0) msg += ` — ${skippedIds} lead(s) skipped (no permission)`;
      msg += '.';
      req.flash(failed > 0 ? 'error' : 'success', msg);
    } else {
      req.flash('error', 'Invalid bulk action.');
    }
  } catch (err) {
    console.error('Bulk action error:', err);
    req.flash('error', 'Bulk action failed.');
  }

  res.redirect(back);
});

// ── CSV Export (selected via ?ids=, or filtered via filter querystring) ───────
router.get('/export', requireAuth, async (req, res) => {
  const user = req.session.user;
  const { ids, status, project_id, assigned_to, manager_id, source, date_from, date_to, followup_type, search, interest_level } = req.query;

  const scope = buildLeadScope(user);
  const conditions = [scope.where];
  const params = [...scope.params];
  let mode = 'filtered';

  if (ids) {
    mode = 'selected';
    const idArr = String(ids).split(',').map(s => parseInt(s)).filter(Boolean);
    if (!idArr.length) {
      req.flash('error', 'No leads selected for export.');
      return res.redirect('/leads');
    }
    if (idArr.length > 10000) {
      req.flash('error', 'Cannot export more than 10000 leads at once.');
      return res.redirect('/leads');
    }
    const ph = idArr.map(() => '?').join(',');
    conditions.push(`l.id IN (${ph})`);
    params.push(...idArr);
  } else {
    if (status) { conditions.push('l.status = ?'); params.push(status); }
    if (project_id) { conditions.push('l.project_id = ?'); params.push(project_id); }
    if (assigned_to && user.role !== 'staff') { conditions.push('l.assigned_to = ?'); params.push(assigned_to); }
    if (manager_id && user.role === 'admin') {
      conditions.push('l.project_id IN (SELECT project_id FROM user_projects WHERE user_id = ?)');
      params.push(manager_id);
    }
    if (source) { conditions.push('l.source = ?'); params.push(source); }
    if (date_from) { conditions.push('DATE(l.created_at) >= ?'); params.push(date_from); }
    if (date_to) { conditions.push('DATE(l.created_at) <= ?'); params.push(date_to); }
    if (search) { conditions.push('(l.full_name LIKE ? OR l.mobile LIKE ?)'); params.push(`%${search}%`, `%${search}%`); }
    const today = new Date().toISOString().split('T')[0];
    const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];
    if (followup_type === 'today') { conditions.push('DATE(l.next_followup_date) = ?'); params.push(today); }
    else if (followup_type === 'due') { conditions.push('l.next_followup_date < ? AND l.next_followup_date IS NOT NULL'); params.push(today); }
    else if (followup_type === 'due_today') { conditions.push('l.next_followup_date <= ? AND l.next_followup_date IS NOT NULL'); params.push(today); }
    else if (followup_type === 'tomorrow') { conditions.push('DATE(l.next_followup_date) = ?'); params.push(tomorrow); }
    else if (followup_type === 'old') { conditions.push('l.next_followup_date < DATE_SUB(?, INTERVAL 7 DAY) AND l.next_followup_date IS NOT NULL'); params.push(today); }
    else if (followup_type === 'none') { conditions.push('l.next_followup_date IS NULL'); }
    if (interest_level) { conditions.push('l.interest_level = ?'); params.push(interest_level); }
  }

  const whereStr = conditions.join(' AND ');

  try {
    const leads = await query(`
      SELECT l.id, l.full_name, l.mobile, l.source, l.status, l.interest_level,
             l.next_followup_date, l.last_remark, l.created_at, l.updated_at,
             p.name as project_name, u.name as assigned_name, m.name as manager_name
      FROM leads l
      LEFT JOIN projects p ON l.project_id = p.id
      LEFT JOIN users u ON l.assigned_to = u.id
      LEFT JOIN users m ON u.manager_id = m.id
      WHERE ${whereStr}
      ORDER BY l.created_at DESC
      LIMIT 10000
    `, params);

    if (!leads.length) {
      req.flash('error', mode === 'selected' ? 'No authorized leads in your selection.' : 'No leads match these filters.');
      return res.redirect('back');
    }

    const csvEsc = (v) => {
      if (v === null || v === undefined) return '';
      const s = String(v);
      if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
      return s;
    };
    const fmtDate = (d) => {
      if (!d) return '';
      const dt = new Date(d);
      if (isNaN(dt.getTime())) return String(d);
      const pad = n => String(n).padStart(2, '0');
      return `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
    };

    const headers = ['Lead ID', 'Name', 'Mobile', 'Email', 'Project', 'Source', 'Assigned To', 'Manager', 'Status', 'Interest', 'Follow-up Date', 'Last Remark', 'Created Date', 'Last Updated Date'];
    const rows = leads.map(l => [
      l.id,
      l.full_name || '',
      l.mobile || '',
      '',
      l.project_name || '',
      l.source || '',
      l.assigned_name || '',
      l.manager_name || '',
      l.status || '',
      l.interest_level || '',
      l.next_followup_date ? String(l.next_followup_date).slice(0, 10) : '',
      l.last_remark || '',
      fmtDate(l.created_at),
      fmtDate(l.updated_at),
    ]);
    const csv = '\uFEFF' + [headers, ...rows].map(r => r.map(csvEsc).join(',')).join('\r\n');

    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const fname = `leadslms_${mode}_leads_${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}.csv`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fname}"`);
    res.send(csv);
  } catch (err) {
    console.error('Lead export error:', err);
    req.flash('error', 'Failed to export leads.');
    res.redirect('/leads');
  }
});

router.get('/:id', requireAuth, async (req, res) => {
  const user = req.session.user;
  try {
    const lead = await authorizedLead(req.params.id, user);
    if (!lead) { req.flash('error', lead === null ? 'Lead not found.' : 'Access denied.'); return res.redirect('/leads'); }

    const fullLead = await queryOne(`
      SELECT l.*, p.name as project_name, u.name as assigned_name
      FROM leads l
      LEFT JOIN projects p ON l.project_id = p.id
      LEFT JOIN users u ON l.assigned_to = u.id
      WHERE l.id = ?
    `, [lead.id]);

    const customFields = await query("SELECT * FROM lead_custom_fields WHERE project_id = ? AND status = 'active' ORDER BY sort_order, id", [lead.project_id]);
    const cfValues = await query('SELECT field_id, value FROM lead_custom_field_values WHERE lead_id = ?', [lead.id]);
    const cfMap = {};
    for (const v of cfValues) cfMap[v.field_id] = v.value;

    const visit = await queryOne('SELECT * FROM lead_visits WHERE lead_id = ? ORDER BY id DESC LIMIT 1', [lead.id]);
    let timeline;
    if (user.role === 'staff') {
      timeline = await query(
        'SELECT l.*, u.name as actor_name FROM lead_activity_logs l LEFT JOIN users u ON l.user_id = u.id WHERE l.lead_id = ? AND l.user_id = ? ORDER BY l.created_at DESC',
        [lead.id, user.id]
      );
    } else if (user.role === 'manager') {
      timeline = await query(
        `SELECT l.*, u.name as actor_name FROM lead_activity_logs l
         LEFT JOIN users u ON l.user_id = u.id
         WHERE l.lead_id = ? AND (l.user_id = ? OR u.manager_id = ?)
         ORDER BY l.created_at DESC`,
        [lead.id, user.id, user.id]
      );
    } else {
      timeline = await query(
        'SELECT l.*, u.name as actor_name FROM lead_activity_logs l LEFT JOIN users u ON l.user_id = u.id WHERE l.lead_id = ? ORDER BY l.created_at DESC',
        [lead.id]
      );
    }

    const staffList = await getProjectStaff(user, lead.project_id);

    const statuses = await getActiveStatuses();

    let staffTrack = null;
    if (user.role === 'staff') {
      staffTrack = await queryOne('SELECT * FROM lead_staff_tracks WHERE lead_id = ? AND staff_id = ?', [lead.id, user.id]);
    }

    let allStaffTracks = [];
    if (user.role !== 'staff') {
      allStaffTracks = await query(
        `SELECT lst.*, u.name as staff_name, ab.name as assigned_by_name
         FROM lead_staff_tracks lst
         LEFT JOIN users u ON lst.staff_id = u.id
         LEFT JOIN users ab ON lst.assigned_by = ab.id
         WHERE lst.lead_id = ? ORDER BY lst.assigned_at`,
        [lead.id]
      );
    }

    res.render('leads/detail', { title: `Lead: ${fullLead.full_name}`, lead: fullLead, customFields, cfMap, visit, timeline, staffList, statuses, staffTrack, allStaffTracks });
  } catch (err) {
    console.error('Lead detail error:', err);
    req.flash('error', 'Failed to load lead.');
    res.redirect('/leads');
  }
});

router.get('/:id/edit', requireAuth, async (req, res) => {
  const user = req.session.user;
  try {
    const lead = await authorizedLead(req.params.id, user);
    if (!lead) { req.flash('error', lead === null ? 'Lead not found.' : 'Access denied.'); return res.redirect('/leads'); }

    let projects;
    if (user.role === 'admin') {
      projects = await query("SELECT id, name FROM projects WHERE status='active' ORDER BY name");
    } else {
      const pids = getUserProjects(user);
      if (pids.length) {
        const ph = pids.map(() => '?').join(',');
        projects = await query(`SELECT id, name FROM projects WHERE id IN (${ph}) ORDER BY name`, pids);
      } else {
        projects = await query("SELECT id, name FROM projects WHERE id = ?", [lead.project_id]);
      }
    }

    const staffList = await getProjectStaff(user, lead.project_id);
    const sources = await getActiveSources();
    const statuses = await getActiveStatuses();
    const customFields = await query("SELECT * FROM lead_custom_fields WHERE project_id = ? AND status = 'active' ORDER BY sort_order, id", [lead.project_id]);
    const cfValues = await query('SELECT field_id, value FROM lead_custom_field_values WHERE lead_id = ?', [lead.id]);
    const customValues = {};
    for (const v of cfValues) customValues[v.field_id] = v.value;

    res.render('leads/form', { title: 'Edit Lead', lead, customFields, customValues, projects, staffList, sources, statuses });
  } catch (err) {
    console.error('Lead edit error:', err);
    req.flash('error', 'Failed to load lead.');
    res.redirect('/leads');
  }
});

router.post('/:id', requireAuth, async (req, res) => {
  const user = req.session.user;
  const leadId = req.params.id;
  try {
    const lead = await authorizedLead(leadId, user);
    if (!lead) { req.flash('error', lead === null ? 'Lead not found.' : 'Access denied.'); return res.redirect('/leads'); }

    const { full_name, mobile, alternate_mobile, source, status, next_followup_date, next_followup_time, last_remark, city, budget } = req.body;
    let { project_id, assigned_to } = req.body;

    if (user.role === 'manager') {
      project_id = lead.project_id;
      if (assigned_to && !(await validateAssignment(user.id, assigned_to))) {
        req.flash('error', 'Cannot assign lead to staff outside your team.');
        return res.redirect(`/leads/${leadId}/edit`);
      }
    } else if (user.role === 'staff') {
      project_id = lead.project_id;
      assigned_to = lead.assigned_to;
    }

    await execute(
      'UPDATE leads SET full_name=?,mobile=?,alternate_mobile=?,project_id=?,source=?,assigned_to=?,status=?,next_followup_date=?,next_followup_time=?,last_remark=?,city=?,budget=?,updated_at=NOW() WHERE id=?',
      [full_name, mobile, alternate_mobile || null, project_id, source || null, assigned_to || null, status || lead.status, next_followup_date || null, next_followup_time || null, last_remark || null, city || null, budget || null, leadId]
    );

    if (status && status !== lead.status) {
      await logActivity(leadId, user.id, 'Status Changed', `Status: "${lead.status}" → "${status}"`);
    }
    if (last_remark && last_remark !== lead.last_remark) {
      await logActivity(leadId, user.id, 'Remark Added', last_remark);
    }
    const oldDate = lead.next_followup_date ? String(lead.next_followup_date).slice(0, 10) : null;
    if (next_followup_date && next_followup_date !== oldDate) {
      await logActivity(leadId, user.id, 'Follow-up Set', `Next follow-up: ${next_followup_date} ${next_followup_time || ''}`);
      await execute('UPDATE leads SET followup_notified = false WHERE id = ?', [leadId]);
    }
    const newAssignedTo = assigned_to || null;
    const oldAssignedTo = lead.assigned_to || null;
    if (String(newAssignedTo) !== String(oldAssignedTo)) {
      const oldStaff = oldAssignedTo ? await queryOne('SELECT name FROM users WHERE id = ?', [oldAssignedTo]) : null;
      const newStaff = newAssignedTo ? await queryOne('SELECT name FROM users WHERE id = ?', [newAssignedTo]) : null;
      const from = oldStaff ? oldStaff.name : 'Unassigned';
      const to = newStaff ? newStaff.name : 'Unassigned';
      await logActivity(leadId, user.id, 'Assignment Changed', `Assigned: "${from}" → "${to}"`);
    }

    const customFields = await query("SELECT id FROM lead_custom_fields WHERE project_id = ? AND status = 'active'", [project_id]);
    for (const cf of customFields) {
      const val = req.body[`cf_${cf.id}`];
      if (val !== undefined) {
        await execute(
          'INSERT INTO lead_custom_field_values (lead_id, field_id, value) VALUES (?,?,?) ON DUPLICATE KEY UPDATE value=VALUES(value)',
          [leadId, cf.id, val]
        );
      }
    }

    req.flash('success', 'Lead updated.');
    res.redirect(`/leads/${leadId}`);
  } catch (err) {
    console.error('Lead update error:', err);
    req.flash('error', 'Failed to update lead.');
    res.redirect(`/leads/${leadId}/edit`);
  }
});

router.post('/:id/remark', requireAuth, async (req, res) => {
  const user = req.session.user;
  const leadId = req.params.id;
  const { remark } = req.body;
  const back = safeReturnUrl(req.body.return_url, `/leads/${leadId}`);
  if (!remark) { req.flash('error', 'Remark cannot be empty.'); return res.redirect(back); }
  try {
    const lead = await authorizedLead(leadId, user);
    if (!lead) { req.flash('error', lead === null ? 'Lead not found.' : 'Access denied.'); return res.redirect('/leads'); }

    if (user.role === 'staff') {
      const track = await queryOne('SELECT id FROM lead_staff_tracks WHERE lead_id = ? AND staff_id = ?', [leadId, user.id]);
      if (track) {
        await execute('UPDATE lead_staff_tracks SET last_remark = ?, first_actioned_at = COALESCE(first_actioned_at, NOW()), updated_at = NOW() WHERE id = ?', [remark, track.id]);
        await logTrackActivity(leadId, user.id, 'Remark Added', remark);
        await logActivity(leadId, user.id, 'Remark Added', `[${user.name}] ${remark}`);
        req.flash('success', 'Remark added.');
        return res.redirect(back);
      }
    }

    await execute('UPDATE leads SET last_remark = ?, last_update_time = NOW(), updated_at = NOW() WHERE id = ?', [remark, leadId]);
    await logActivity(leadId, user.id, 'Remark Added', remark);
    req.flash('success', 'Remark added.');
  } catch (err) {
    console.error(err);
    req.flash('error', 'Failed to add remark.');
  }
  res.redirect(back);
});

router.post('/:id/followup', requireAuth, async (req, res) => {
  const user = req.session.user;
  const leadId = req.params.id;
  const { next_followup_date, next_followup_time, remark } = req.body;
  const back = safeReturnUrl(req.body.return_url, `/leads/${leadId}`);
  if (!next_followup_date) { req.flash('error', 'Follow-up date required.'); return res.redirect(back); }
  try {
    const lead = await authorizedLead(leadId, user);
    if (!lead) { req.flash('error', lead === null ? 'Lead not found.' : 'Access denied.'); return res.redirect('/leads'); }

    if (user.role === 'staff') {
      const track = await queryOne('SELECT id FROM lead_staff_tracks WHERE lead_id = ? AND staff_id = ?', [leadId, user.id]);
      if (track) {
        if (remark) {
          await execute('UPDATE lead_staff_tracks SET next_followup_date=?, next_followup_time=?, last_remark=?, followup_notified=false, first_actioned_at=COALESCE(first_actioned_at,NOW()), updated_at=NOW() WHERE id=?',
            [next_followup_date, next_followup_time || null, remark, track.id]);
        } else {
          await execute('UPDATE lead_staff_tracks SET next_followup_date=?, next_followup_time=?, followup_notified=false, first_actioned_at=COALESCE(first_actioned_at,NOW()), updated_at=NOW() WHERE id=?',
            [next_followup_date, next_followup_time || null, track.id]);
        }
        await logTrackActivity(leadId, user.id, 'Follow-up Set', `Next follow-up: ${next_followup_date} ${next_followup_time || ''}${remark ? ' — ' + remark : ''}`);
        await logActivity(leadId, user.id, 'Follow-up Set', `[${user.name}] Next follow-up: ${next_followup_date} ${next_followup_time || ''}${remark ? ' — ' + remark : ''}`);
        req.flash('success', 'Follow-up updated.');
        return res.redirect(back);
      }
    }

    if (remark) {
      await execute('UPDATE leads SET next_followup_date=?, next_followup_time=?, last_remark=?, followup_notified=false, last_update_time=NOW(), updated_at=NOW() WHERE id=?',
        [next_followup_date, next_followup_time || null, remark, leadId]);
    } else {
      await execute('UPDATE leads SET next_followup_date=?, next_followup_time=?, followup_notified=false, last_update_time=NOW(), updated_at=NOW() WHERE id=?',
        [next_followup_date, next_followup_time || null, leadId]);
    }
    await logActivity(leadId, user.id, 'Follow-up Set', `Next follow-up: ${next_followup_date} ${next_followup_time || ''}${remark ? ' — ' + remark : ''}`);
    req.flash('success', 'Follow-up updated.');
  } catch (err) {
    console.error(err);
    req.flash('error', 'Failed to update follow-up.');
  }
  res.redirect(back);
});

router.post('/:id/visit', requireAuth, async (req, res) => {
  const user = req.session.user;
  const leadId = req.params.id;
  const { visit_date, visit_time, visit_status, visit_owner, visited_by, visit_feedback } = req.body;
  try {
    const lead = await authorizedLead(leadId, user);
    if (!lead) { req.flash('error', lead === null ? 'Lead not found.' : 'Access denied.'); return res.redirect('/leads'); }

    if (user.role === 'staff') {
      const track = await queryOne('SELECT id FROM lead_staff_tracks WHERE lead_id = ? AND staff_id = ?', [leadId, user.id]);
      if (track) {
        const trackVisitStatus = visit_status === 'Done' ? 'Visit Done' : 'Visit Planned';
        await execute(
          'UPDATE lead_staff_tracks SET visit_date=?,visit_time=?,visit_status=?,visit_owner=?,visited_by=?,visit_feedback=?,status=?,first_actioned_at=COALESCE(first_actioned_at,NOW()),updated_at=NOW() WHERE id=?',
          [visit_date || null, visit_time || null, visit_status || 'Planned', visit_owner || null, visited_by || null, visit_feedback || null, trackVisitStatus, track.id]
        );
        await logTrackActivity(leadId, user.id, `Visit ${visit_status || 'Planned'}`, `Visit: ${visit_date || 'TBD'}${visit_feedback ? ' — ' + visit_feedback : ''}`);
        await logActivity(leadId, user.id, `Visit ${visit_status || 'Planned'}`, `[${user.name}] Visit: ${visit_date || 'TBD'}${visit_feedback ? ' — ' + visit_feedback : ''}`);
        req.flash('success', 'Visit updated.');
        return res.redirect(`/leads/${leadId}`);
      }
    }

    const existing = await queryOne('SELECT id FROM lead_visits WHERE lead_id = ?', [leadId]);
    if (existing) {
      await execute(
        'UPDATE lead_visits SET visit_date=?,visit_time=?,visit_status=?,visit_owner=?,visited_by=?,visit_feedback=?,updated_at=NOW() WHERE lead_id=?',
        [visit_date || null, visit_time || null, visit_status || 'Planned', visit_owner || null, visited_by || null, visit_feedback || null, leadId]
      );
    } else {
      await execute(
        'INSERT INTO lead_visits (lead_id, visit_date, visit_time, visit_status, visit_owner, visited_by, visit_feedback) VALUES (?,?,?,?,?,?,?)',
        [leadId, visit_date || null, visit_time || null, visit_status || 'Planned', visit_owner || null, visited_by || null, visit_feedback || null]
      );
    }
    const newStatus = visit_status === 'Done' ? 'Visit Done' : 'Visit Planned';
    await execute('UPDATE leads SET status = ?, updated_at = NOW() WHERE id = ?', [newStatus, leadId]);
    await logActivity(leadId, user.id, `Visit ${visit_status || 'Planned'}`, `Visit: ${visit_date || 'TBD'}${visit_feedback ? ' — ' + visit_feedback : ''}`);
    if (isVisitPlannedStatus(newStatus)) {
      sendCapiEventAsync({
        eventName: 'VisitPlanned',
        lead: { id: leadId, full_name: lead.full_name, mobile: lead.mobile, email: lead.email || null, city: lead.city || null },
        source: 'manual',
        customData: { visit_date: visit_date || null }
      });
    }
    req.flash('success', 'Visit updated.');
  } catch (err) {
    console.error(err);
    req.flash('error', 'Failed to update visit.');
  }
  res.redirect(`/leads/${leadId}`);
});

router.post('/:id/track/status', requireAuth, async (req, res) => {
  const user = req.session.user;
  const leadId = req.params.id;
  const { status } = req.body;
  if (user.role !== 'staff') { return res.redirect(`/leads/${leadId}`); }
  try {
    const lead = await authorizedLead(leadId, user);
    if (!lead) { req.flash('error', 'Lead not found.'); return res.redirect('/leads'); }
    const track = await queryOne('SELECT id, status as old_status FROM lead_staff_tracks WHERE lead_id = ? AND staff_id = ?', [leadId, user.id]);
    if (!track) { req.flash('error', 'No track found on this lead.'); return res.redirect(`/leads/${leadId}`); }
    await execute('UPDATE lead_staff_tracks SET status=?, first_actioned_at=COALESCE(first_actioned_at,NOW()), updated_at=NOW() WHERE id=?', [status, track.id]);
    await logTrackActivity(leadId, user.id, 'Status Changed', `Status: "${track.old_status}" → "${status}"`);
    await logActivity(leadId, user.id, 'Status Changed', `[${user.name}] Status: "${track.old_status}" → "${status}"`);
    req.flash('success', 'Status updated.');
  } catch (err) {
    console.error(err);
    req.flash('error', 'Failed to update status.');
  }
  res.redirect(`/leads/${leadId}`);
});

router.post('/:id/multi-assign', requireAuth, async (req, res) => {
  const user = req.session.user;
  const leadId = req.params.id;
  if (user.role === 'staff') { req.flash('error', 'Access denied.'); return res.redirect(`/leads/${leadId}`); }
  try {
    const lead = await authorizedLead(leadId, user);
    if (!lead) { req.flash('error', 'Lead not found.'); return res.redirect('/leads'); }

    let staffIds = req.body.staff_ids;
    if (!staffIds) staffIds = [];
    if (!Array.isArray(staffIds)) staffIds = [staffIds];
    staffIds = staffIds.map(id => parseInt(id)).filter(Boolean);

    if (!staffIds.length) {
      req.flash('error', 'Select at least one staff member.');
      return res.redirect(`/leads/${leadId}`);
    }

    let created = 0;
    for (const staffId of staffIds) {
      if (user.role === 'manager' && !(await validateAssignment(user.id, staffId))) {
        req.flash('error', 'Can only assign to staff in your team.');
        return res.redirect(`/leads/${leadId}`);
      }
      const existing = await queryOne('SELECT id FROM lead_staff_tracks WHERE lead_id = ? AND staff_id = ?', [leadId, staffId]);
      if (!existing) {
        await execute('INSERT INTO lead_staff_tracks (lead_id, staff_id, assigned_by, status) VALUES (?,?,?,?)',
          [leadId, staffId, user.id, 'New Lead']);
        const staffUser = await queryOne('SELECT name FROM users WHERE id = ?', [staffId]);
        await logActivity(leadId, user.id, 'Multi-Assigned', `Lead shared with ${staffUser ? staffUser.name : 'staff #' + staffId} — independent follow-up track created.`);
        await logTrackActivity(leadId, staffId, 'Track Created', `Track created by ${user.name}. Lead assigned for independent follow-up.`);
        created++;
      }
    }

    req.flash('success', created > 0 ? `Lead shared with ${created} staff member(s). Each has an independent follow-up track.` : 'Selected staff already have tracks on this lead.');
  } catch (err) {
    console.error(err);
    req.flash('error', 'Failed to multi-assign lead.');
  }
  res.redirect(`/leads/${leadId}`);
});

router.post('/:id/tracks/:staffId/remove', requireAuth, async (req, res) => {
  const user = req.session.user;
  const leadId = req.params.id;
  const staffId = req.params.staffId;
  if (user.role === 'staff') { req.flash('error', 'Access denied.'); return res.redirect(`/leads/${leadId}`); }
  try {
    const lead = await authorizedLead(leadId, user);
    if (!lead) { req.flash('error', 'Lead not found.'); return res.redirect('/leads'); }
    const staffUser = await queryOne('SELECT name FROM users WHERE id = ?', [staffId]);
    await execute('DELETE FROM lead_track_logs WHERE lead_id = ? AND staff_id = ?', [leadId, staffId]);
    await execute('DELETE FROM lead_staff_tracks WHERE lead_id = ? AND staff_id = ?', [leadId, staffId]);
    await logActivity(leadId, user.id, 'Track Removed', `Follow-up track removed for ${staffUser ? staffUser.name : 'staff #' + staffId}.`);
    req.flash('success', 'Staff track removed.');
  } catch (err) {
    console.error(err);
    req.flash('error', 'Failed to remove track.');
  }
  res.redirect(`/leads/${leadId}`);
});

router.post('/:id/assign', requireAuth, async (req, res) => {
  const user = req.session.user;
  const leadId = req.params.id;
  const { assigned_to } = req.body;
  const back = safeReturnUrl(req.body.return_url, `/leads/${leadId}`);

  if (user.role === 'staff') { req.flash('error', 'Access denied.'); return res.redirect(back); }

  try {
    const lead = await authorizedLead(leadId, user);
    if (!lead) { req.flash('error', lead === null ? 'Lead not found.' : 'Access denied.'); return res.redirect('/leads'); }

    if (user.role === 'manager' && assigned_to) {
      if (!(await validateAssignment(user.id, assigned_to))) {
        req.flash('error', 'Can only assign to staff in your team.'); return res.redirect(back);
      }
    }

    const prevStaff = lead.assigned_to ? await queryOne('SELECT name FROM users WHERE id = ?', [lead.assigned_to]) : null;
    const assignedUser = assigned_to ? await queryOne('SELECT name FROM users WHERE id = ?', [assigned_to]) : null;
    await execute('UPDATE leads SET assigned_to = ?, updated_at = NOW() WHERE id = ?', [assigned_to || null, leadId]);
    await logActivity(leadId, user.id, 'Assignment Changed', `Assigned: "${prevStaff ? prevStaff.name : 'Unassigned'}" → "${assignedUser ? assignedUser.name : 'Unassigned'}"`);
    req.flash('success', 'Lead reassigned.');
  } catch (err) {
    console.error(err);
    req.flash('error', 'Failed to reassign lead.');
  }
  res.redirect(back);
});

// ── Quick inline status change (JSON API, called from leads list) ─────────────
router.post('/:id/quick-status', requireAuth, async (req, res) => {
  const user = req.session.user;
  const leadId = req.params.id;
  const { status } = req.body;

  if (!status) return res.status(400).json({ ok: false, error: 'Status required.' });

  try {
    const validStatus = await queryOne(
      "SELECT name, color FROM lead_statuses WHERE name = ? AND status = 'active'",
      [status]
    );
    if (!validStatus) return res.status(400).json({ ok: false, error: 'Invalid status.' });

    const lead = await authorizedLead(leadId, user);
    if (!lead) return res.status(lead === null ? 404 : 403).json({ ok: false, error: lead === null ? 'Lead not found.' : 'Access denied.' });

    const prevStatus = lead.status;

    if (user.role === 'staff') {
      const track = await queryOne('SELECT id FROM lead_staff_tracks WHERE lead_id = ? AND staff_id = ?', [leadId, user.id]);
      if (track) {
        await execute('UPDATE lead_staff_tracks SET status = ?, first_actioned_at = COALESCE(first_actioned_at, NOW()), updated_at = NOW() WHERE id = ?', [status, track.id]);
        await logTrackActivity(leadId, user.id, 'Status Changed', `"${prevStatus}" → "${status}"`);
        await logActivity(leadId, user.id, 'Status Changed', `[${user.name}] "${prevStatus}" → "${status}"`);
        return res.json({ ok: true, status, color: validStatus.color });
      }
    }

    await execute('UPDATE leads SET status = ?, followup_notified = false, last_update_time = NOW(), updated_at = NOW() WHERE id = ?', [status, leadId]);
    await logActivity(leadId, user.id, 'Status Changed', `"${prevStatus}" → "${status}"`);
    if (isInterestedStatus(status) && !isInterestedStatus(prevStatus)) {
      sendCapiEventAsync({
        eventName: 'InterestedLead',
        lead: { id: leadId, full_name: lead.full_name, mobile: lead.mobile, email: lead.email || null, city: lead.city || null },
        source: 'manual'
      });
    }
    res.json({ ok: true, status, color: validStatus.color });
  } catch (err) {
    console.error('Quick status error:', err);
    res.status(500).json({ ok: false, error: 'Failed to update status.' });
  }
});

router.post('/:id/log-call', requireAuth, async (req, res) => {
  const user = req.session.user;
  const leadId = req.params.id;
  const { outcome } = req.body;
  try {
    const lead = await authorizedLead(leadId, user);
    if (!lead) return res.status(lead === null ? 404 : 403).json({ ok: false, error: lead === null ? 'Lead not found.' : 'Access denied.' });
    await execute('INSERT INTO lead_call_logs (lead_id, user_id, outcome) VALUES (?,?,?)', [leadId, user.id, outcome || null]);
    await execute('UPDATE leads SET last_call_time = NOW(), last_update_time = NOW(), updated_at = NOW() WHERE id = ?', [leadId]);
    const outcomeText = outcome ? ` — ${outcome}` : '';
    await logActivity(leadId, user.id, 'Call Made', `Called by ${user.name}${outcomeText}`);
    res.json({ ok: true });
  } catch (err) {
    console.error('Log call error:', err);
    res.status(500).json({ ok: false, error: 'Failed to log call.' });
  }
});

router.post('/:id/log-whatsapp', requireAuth, async (req, res) => {
  const user = req.session.user;
  const leadId = req.params.id;
  try {
    const lead = await authorizedLead(leadId, user);
    if (!lead) return res.status(lead === null ? 404 : 403).json({ ok: false });
    await execute('UPDATE leads SET last_whatsapp_time = NOW(), last_update_time = NOW(), updated_at = NOW() WHERE id = ?', [leadId]);
    await logActivity(leadId, user.id, 'WhatsApp Sent', `WhatsApp initiated by ${user.name}`);
    res.json({ ok: true });
  } catch (err) {
    console.error('Log WhatsApp error:', err);
    res.status(500).json({ ok: false });
  }
});

router.post('/:id/interest', requireAuth, async (req, res) => {
  const user = req.session.user;
  const leadId = req.params.id;
  const { level } = req.body;
  const validLevels = ['HOT', 'WARM', 'COLD', ''];
  if (!validLevels.includes(level || '')) return res.status(400).json({ ok: false, error: 'Invalid level.' });
  try {
    const lead = await authorizedLead(leadId, user);
    if (!lead) return res.status(lead === null ? 404 : 403).json({ ok: false });
    await execute('UPDATE leads SET interest_level = ?, last_update_time = NOW(), updated_at = NOW() WHERE id = ?', [level || null, leadId]);
    if (lead.interest_level !== (level || null)) {
      await logActivity(leadId, user.id, 'Interest Level', `Set to "${level || 'None'}" by ${user.name}`);
    }
    res.json({ ok: true, level: level || null });
  } catch (err) {
    console.error('Interest level error:', err);
    res.status(500).json({ ok: false });
  }
});

async function logActivity(leadId, userId, action, description) {
  try {
    await execute(
      'INSERT INTO lead_activity_logs (lead_id, user_id, action, description) VALUES (?,?,?,?)',
      [leadId, userId, action, description]
    );
  } catch (err) {
    console.error('Activity log error:', err);
  }
}

async function logTrackActivity(leadId, staffId, action, description) {
  try {
    await execute(
      'INSERT INTO lead_track_logs (lead_id, staff_id, action, description) VALUES (?,?,?,?)',
      [leadId, staffId, action, description]
    );
  } catch (err) {
    console.error('Track log error:', err);
  }
}

module.exports = router;
