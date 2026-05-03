const express = require('express');
const router = express.Router();
const { requireAuth, requireAdmin, requireManagerOrAdmin } = require('../middleware/auth');
const { query, queryOne } = require('../db/connection');

function getPeriodDates(period) {
  const now = new Date();
  const today = now.toISOString().split('T')[0];
  let dateFrom, dateTo;
  if (period === 'today') {
    dateFrom = dateTo = today;
  } else if (period === 'week') {
    const d = new Date(now);
    d.setDate(d.getDate() - d.getDay());
    dateFrom = d.toISOString().split('T')[0];
    dateTo = today;
  } else {
    dateFrom = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-01`;
    dateTo = today;
  }
  return { dateFrom, dateTo };
}

async function getActiveStatuses() {
  return query("SELECT name, color FROM lead_statuses WHERE status = 'active' ORDER BY sort_order, id");
}

// v1.0.4 — Simplified Team Performance metrics.
// All counts are activity-timestamp based, not lead creation date.
//   freshAssigned    : leads assigned to this staff in range (lead created_at)
//   callsCount       : total call log entries (every call counts, repeats too)
//   followupsCount   : every Follow-up Set activity (repeats count)
//   interestedCount  : distinct leads whose status was changed TO an "Interested"
//                      status by this staff in range (excludes "Not Interested")
//   visitsDoneCount  : Visit Done activity entries (planned visits NOT counted)
async function getStaffMetrics(staffId, dateFrom, dateTo) {
  const [fresh, calls, followups, interested, visitsDone] = await Promise.all([
    query(
      `SELECT COUNT(*) as cnt FROM leads
       WHERE assigned_to=? AND DATE(created_at) BETWEEN ? AND ?`,
      [staffId, dateFrom, dateTo]
    ),
    query(
      `SELECT COUNT(*) as cnt FROM lead_call_logs
       WHERE user_id=? AND DATE(created_at) BETWEEN ? AND ?`,
      [staffId, dateFrom, dateTo]
    ),
    query(
      `SELECT COUNT(*) as cnt FROM lead_activity_logs
       WHERE user_id=? AND action='Follow-up Set'
         AND DATE(created_at) BETWEEN ? AND ?`,
      [staffId, dateFrom, dateTo]
    ),
    query(
      `SELECT COUNT(DISTINCT lead_id) as cnt FROM lead_activity_logs
       WHERE user_id=? AND action='Status Changed'
         AND DATE(created_at) BETWEEN ? AND ?
         AND LOWER(description) LIKE '%\u2192 "interested%'`,
      [staffId, dateFrom, dateTo]
    ),
    query(
      `SELECT COUNT(*) as cnt FROM lead_activity_logs
       WHERE user_id=? AND action='Visit Done'
         AND DATE(created_at) BETWEEN ? AND ?`,
      [staffId, dateFrom, dateTo]
    ),
  ]);

  return {
    freshAssigned:   parseInt(fresh[0].cnt)      || 0,
    callsCount:      parseInt(calls[0].cnt)      || 0,
    followupsCount:  parseInt(followups[0].cnt)  || 0,
    interestedCount: parseInt(interested[0].cnt) || 0,
    visitsDoneCount: parseInt(visitsDone[0].cnt) || 0,
  };
}

router.get('/my-performance', requireAuth, async (req, res) => {
  const user = req.session.user;
  const period = req.query.period || 'today';
  const { dateFrom, dateTo } = getPeriodDates(period);
  const metrics = await getStaffMetrics(user.id, dateFrom, dateTo);
  res.render('reports/my-performance', { title: 'My Performance', metrics, period, dateFrom, dateTo });
});

router.get('/team', requireManagerOrAdmin, async (req, res) => {
  const user = req.session.user;
  const period = req.query.period || 'today';
  const staffId = req.query.staff_id || null;
  const { dateFrom, dateTo } = getPeriodDates(period);

  let staffList;
  if (user.role === 'admin') {
    const managerId = req.query.manager_id && req.query.manager_id !== 'undefined' ? req.query.manager_id : null;
    if (managerId) {
      staffList = await query("SELECT id, name FROM users WHERE role='staff' AND manager_id=? AND status='active' ORDER BY name", [managerId]);
    } else {
      staffList = await query("SELECT id, name FROM users WHERE role='staff' AND status='active' ORDER BY name");
    }
  } else {
    staffList = await query("SELECT id, name FROM users WHERE role='staff' AND manager_id=? AND status='active' ORDER BY name", [user.id]);
  }

  const teamMetrics = [];
  for (const staff of staffList) {
    const m = await getStaffMetrics(staff.id, dateFrom, dateTo);
    teamMetrics.push({ ...staff, ...m });
  }

  const selectedStaff = staffId ? staffList.find(s => String(s.id) === String(staffId)) : null;
  const selectedStaffMetrics = selectedStaff ? await getStaffMetrics(selectedStaff.id, dateFrom, dateTo) : null;
  const managers = user.role === 'admin' ? await query("SELECT id, name FROM users WHERE role='manager' AND status='active' ORDER BY name") : [];

  res.render('reports/team', {
    title: 'Team Performance',
    teamMetrics,
    period,
    dateFrom,
    dateTo,
    staffList,
    selectedStaff,
    selectedStaffMetrics,
    managers,
    filters: { staff_id: staffId, manager_id: req.query.manager_id }
  });
});

router.get('/admin', requireAdmin, async (req, res) => {
  const period = req.query.period || 'today';
  const { dateFrom, dateTo } = getPeriodDates(period);
  const customDateFrom = req.query.date_from || dateFrom;
  const customDateTo = req.query.date_to || dateTo;
  const statuses = await getActiveStatuses();

  const projects = await query("SELECT id, name FROM projects ORDER BY name");
  const managers = await query("SELECT id, name FROM users WHERE role='manager' AND status='active' ORDER BY name");
  const allStaff = await query("SELECT id, name FROM users WHERE role='staff' AND status='active' ORDER BY name");

  const projectId = req.query.project_id || null;
  const managerId = req.query.manager_id || null;
  const staffId = req.query.staff_id || null;

  let projectStats = [];
  if (!staffId) {
    const pConditions = [];
    const pParams = [];
    if (projectId) { pConditions.push('p.id = ?'); pParams.push(projectId); }
    if (managerId) { pConditions.push('p.manager_id = ?'); pParams.push(managerId); }
    const pWhere = pConditions.length ? 'WHERE ' + pConditions.join(' AND ') : 'WHERE 1=1';
    projectStats = await query(`
      SELECT p.id, p.name,
        COUNT(DISTINCT CASE WHEN DATE(l.created_at) BETWEEN ? AND ? THEN l.id END) as new_leads,
        COUNT(DISTINCT l.id) as total_leads
      FROM projects p
      LEFT JOIN leads l ON l.project_id = p.id
      ${pWhere}
      GROUP BY p.id ORDER BY p.name
    `, [customDateFrom, customDateTo, ...pParams]);

    for (const ps of projectStats) {
      ps.statusCounts = {};
      for (const s of statuses) {
        const row = await query('SELECT COUNT(*) as cnt FROM leads WHERE project_id = ? AND status = ?', [ps.id, s.name]);
        ps.statusCounts[s.name] = parseInt(row[0].cnt);
      }
    }
  }

  const selectedStaff = staffId ? await queryOne("SELECT id, name FROM users WHERE id = ? AND role = 'staff'", [staffId]) : null;
  const selectedStaffMetrics = selectedStaff ? await getStaffMetrics(selectedStaff.id, customDateFrom, customDateTo) : null;

  let filteredStaff = allStaff;
  if (managerId) {
    filteredStaff = await query("SELECT id, name FROM users WHERE role='staff' AND manager_id=? AND status='active' ORDER BY name", [managerId]);
  } else if (projectId) {
    const mgr = await queryOne('SELECT manager_id FROM projects WHERE id = ?', [projectId]);
    if (mgr && mgr.manager_id) filteredStaff = await query("SELECT id, name FROM users WHERE role='staff' AND manager_id=? AND status='active' ORDER BY name", [mgr.manager_id]);
  }

  const scopedSelectedStaff = selectedStaff && filteredStaff.find(s => String(s.id) === String(selectedStaff.id)) ? selectedStaff : (managerId || projectId ? null : selectedStaff);
  const scopedSelectedStaffMetrics = scopedSelectedStaff ? await getStaffMetrics(scopedSelectedStaff.id, customDateFrom, customDateTo) : null;

  res.render('reports/admin', {
    title: 'Reports',
    period, dateFrom: customDateFrom, dateTo: customDateTo,
    projects, managers, allStaff: filteredStaff, statuses,
    projectStats, selectedStaff: scopedSelectedStaff, selectedStaffMetrics: scopedSelectedStaffMetrics,
    filters: { project_id: projectId, manager_id: managerId, staff_id: staffId, date_from: customDateFrom, date_to: customDateTo }
  });
});

module.exports = router;
