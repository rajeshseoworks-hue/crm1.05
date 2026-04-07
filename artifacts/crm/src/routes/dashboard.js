const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { query } = require('../db/connection');

router.get('/', requireAuth, async (req, res) => {
  const user = req.session.user;
  try {
    let where = '';
    let params = [];

    if (user.role === 'manager') {
      const pids = user.project_ids && user.project_ids.length ? user.project_ids : (user.project_id ? [user.project_id] : []);
      if (pids.length) {
        const ph = pids.map(() => '?').join(',');
        where = `WHERE l.project_id IN (${ph})`;
        params = [...pids];
      } else {
        where = 'WHERE 1=0';
      }
    } else if (user.role === 'staff') {
      where = 'WHERE l.assigned_to = ?';
      params = [user.id];
    }

    const today = new Date().toISOString().split('T')[0];
    const baseWhere = where || 'WHERE 1=1';
    const baseParams = [...params];

    const statuses = await query("SELECT name, color FROM lead_statuses WHERE status = 'active' ORDER BY sort_order, id");

    const statusCountRows = await query(
      `SELECT l.status, COUNT(*) as cnt FROM leads l ${baseWhere} GROUP BY l.status`,
      baseParams
    );
    const statusCounts = {};
    statuses.forEach(s => { statusCounts[s.name] = 0; });
    statusCountRows.forEach(r => { statusCounts[r.status] = parseInt(r.cnt); });

    const [todayFollowup, dueFollowup, totalLeads] = await Promise.all([
      query(`SELECT COUNT(*) as cnt FROM leads l ${baseWhere} AND DATE(l.next_followup_date) = ?`, [...baseParams, today]),
      query(`SELECT COUNT(*) as cnt FROM leads l ${baseWhere} AND l.next_followup_date < ? AND l.next_followup_date IS NOT NULL`, [...baseParams, today]),
      query(`SELECT COUNT(*) as cnt FROM leads l ${baseWhere}`, baseParams),
    ]);

    const dueSql = `
      SELECT l.id, l.full_name, l.mobile, l.status, l.next_followup_date, l.next_followup_time,
             p.name as project_name, u.name as assigned_name
      FROM leads l
      LEFT JOIN projects p ON l.project_id = p.id
      LEFT JOIN users u ON l.assigned_to = u.id
      ${baseWhere} AND l.next_followup_date <= ? AND l.next_followup_date IS NOT NULL
      ORDER BY l.next_followup_date ASC LIMIT 10
    `;
    const dueLeads = await query(dueSql, [...baseParams, today]);

    let projectCards = [];
    let userProjects = [];

    if (user.role === 'admin') {
      userProjects = await query("SELECT id, name FROM projects WHERE status = 'active' ORDER BY name ASC", []);
    } else {
      const pids = user.project_ids && user.project_ids.length ? user.project_ids : (user.project_id ? [user.project_id] : []);
      if (pids.length) {
        const ph = pids.map(() => '?').join(',');
        userProjects = await query(`SELECT id, name FROM projects WHERE id IN (${ph}) AND status = 'active' ORDER BY name ASC`, pids);
      }
    }

    if (userProjects.length > 0) {
      projectCards = await buildProjectCards(userProjects, statuses, today, user);
    }

    res.render('dashboard/index', {
      title: 'Dashboard',
      statuses,
      statusCounts,
      stats: {
        todayFollowup: todayFollowup[0].cnt,
        dueFollowup: dueFollowup[0].cnt,
        totalLeads: totalLeads[0].cnt,
      },
      dueLeads,
      projectCards
    });
  } catch (err) {
    console.error('Dashboard error:', err);
    req.flash('error', 'Failed to load dashboard.');
    res.render('dashboard/index', { title: 'Dashboard', statuses: [], statusCounts: {}, stats: {}, dueLeads: [], projectCards: [] });
  }
});

async function buildProjectCards(projects, statuses, today, user) {
  if (!projects.length) return [];

  const projIds = projects.map(p => p.id);
  const ph = projIds.map(() => '?').join(',');

  let extraWhere = '';
  let extraParams = [];
  if (user.role === 'staff') {
    extraWhere = ' AND l.assigned_to = ?';
    extraParams = [user.id];
  }

  const [statusRows, totalRows, dueRows, todayFuRows, dueLeadRows] = await Promise.all([
    query(
      `SELECT l.project_id, l.status, COUNT(*) as cnt FROM leads l WHERE l.project_id IN (${ph})${extraWhere} GROUP BY l.project_id, l.status`,
      [...projIds, ...extraParams]
    ),
    query(
      `SELECT l.project_id, COUNT(*) as cnt FROM leads l WHERE l.project_id IN (${ph})${extraWhere} GROUP BY l.project_id`,
      [...projIds, ...extraParams]
    ),
    query(
      `SELECT l.project_id, COUNT(*) as cnt FROM leads l WHERE l.project_id IN (${ph})${extraWhere} AND l.next_followup_date < ? AND l.next_followup_date IS NOT NULL GROUP BY l.project_id`,
      [...projIds, ...extraParams, today]
    ),
    query(
      `SELECT l.project_id, COUNT(*) as cnt FROM leads l WHERE l.project_id IN (${ph})${extraWhere} AND DATE(l.next_followup_date) = ? GROUP BY l.project_id`,
      [...projIds, ...extraParams, today]
    ),
    query(
      `SELECT l.id, l.project_id, l.full_name, l.mobile, l.status, l.next_followup_date, l.next_followup_time,
              u.name as assigned_name
       FROM leads l
       LEFT JOIN users u ON l.assigned_to = u.id
       WHERE l.project_id IN (${ph})${extraWhere} AND l.next_followup_date <= ? AND l.next_followup_date IS NOT NULL
       ORDER BY l.next_followup_date ASC`,
      [...projIds, ...extraParams, today]
    ),
  ]);

  const statusMap = {};
  statusRows.forEach(r => {
    if (!statusMap[r.project_id]) statusMap[r.project_id] = {};
    statusMap[r.project_id][r.status] = parseInt(r.cnt);
  });

  const totalMap = {};
  totalRows.forEach(r => { totalMap[r.project_id] = parseInt(r.cnt); });

  const dueMap = {};
  dueRows.forEach(r => { dueMap[r.project_id] = parseInt(r.cnt); });

  const todayFuMap = {};
  todayFuRows.forEach(r => { todayFuMap[r.project_id] = parseInt(r.cnt); });

  const dueLeadsMap = {};
  dueLeadRows.forEach(r => {
    if (!dueLeadsMap[r.project_id]) dueLeadsMap[r.project_id] = [];
    if (dueLeadsMap[r.project_id].length < 5) {
      dueLeadsMap[r.project_id].push(r);
    }
  });

  return projects.map(proj => {
    const sd = statusMap[proj.id] || {};
    const statusData = {};
    statuses.forEach(s => { statusData[s.name] = sd[s.name] || 0; });

    return {
      id: proj.id,
      name: proj.name,
      statusData,
      dueFollowup: dueMap[proj.id] || 0,
      todayFollowup: todayFuMap[proj.id] || 0,
      total: totalMap[proj.id] || 0,
      dueLeads: dueLeadsMap[proj.id] || [],
    };
  });
}

module.exports = router;
