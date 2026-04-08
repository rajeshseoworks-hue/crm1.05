const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { query } = require('../db/connection');

router.get('/', requireAuth, async (req, res) => {
  const user = req.session.user;
  try {
    const today = new Date().toISOString().split('T')[0];
    const statuses = await query("SELECT name, color FROM lead_statuses WHERE status = 'active' ORDER BY sort_order, id");

    let statusCounts = {};
    statuses.forEach(s => { statusCounts[s.name] = 0; });

    let todayFollowupCnt = 0, dueFollowupCnt = 0, totalLeadsCnt = 0;
    let dueLeads = [];

    if (user.role === 'staff') {
      const sid = user.id;
      const trackJoin = `LEFT JOIN lead_staff_tracks my_track ON my_track.lead_id = l.id AND my_track.staff_id = ${parseInt(sid)}`;
      const scopeWhere = `(l.assigned_to = ? OR my_track.id IS NOT NULL)`;

      const statusCountRows = await query(
        `SELECT COALESCE(my_track.status, l.status) as eff_status, COUNT(*) as cnt
         FROM leads l ${trackJoin}
         WHERE ${scopeWhere}
         GROUP BY eff_status`,
        [sid]
      );
      statusCountRows.forEach(r => { statusCounts[r.eff_status] = parseInt(r.cnt); });

      const [todayFu, dueFu, total] = await Promise.all([
        query(
          `SELECT COUNT(*) as cnt FROM leads l ${trackJoin}
           WHERE ${scopeWhere} AND DATE(COALESCE(my_track.next_followup_date, l.next_followup_date)) = ?`,
          [sid, today]
        ),
        query(
          `SELECT COUNT(*) as cnt FROM leads l ${trackJoin}
           WHERE ${scopeWhere} AND COALESCE(my_track.next_followup_date, l.next_followup_date) < ? AND COALESCE(my_track.next_followup_date, l.next_followup_date) IS NOT NULL`,
          [sid, today]
        ),
        query(
          `SELECT COUNT(*) as cnt FROM leads l ${trackJoin} WHERE ${scopeWhere}`,
          [sid]
        ),
      ]);
      todayFollowupCnt = todayFu[0].cnt;
      dueFollowupCnt = dueFu[0].cnt;
      totalLeadsCnt = total[0].cnt;

      dueLeads = await query(
        `SELECT l.id, l.full_name, l.mobile,
                COALESCE(my_track.status, l.status) as status,
                COALESCE(my_track.next_followup_date, l.next_followup_date) as next_followup_date,
                COALESCE(my_track.next_followup_time, l.next_followup_time) as next_followup_time,
                p.name as project_name, u.name as assigned_name
         FROM leads l ${trackJoin}
         LEFT JOIN projects p ON l.project_id = p.id
         LEFT JOIN users u ON l.assigned_to = u.id
         WHERE ${scopeWhere} AND COALESCE(my_track.next_followup_date, l.next_followup_date) <= ? AND COALESCE(my_track.next_followup_date, l.next_followup_date) IS NOT NULL
         ORDER BY next_followup_date ASC LIMIT 10`,
        [sid, today]
      );

    } else {
      let where = '';
      let params = [];
      if (user.role === 'manager') {
        where = `WHERE (l.assigned_to = ? OR l.assigned_to IN (SELECT id FROM users WHERE manager_id = ? AND role = 'staff' AND status = 'active'))`;
        params = [user.id, user.id];
      } else {
        where = 'WHERE 1=1';
      }

      const statusCountRows = await query(
        `SELECT l.status, COUNT(*) as cnt FROM leads l ${where} GROUP BY l.status`,
        params
      );
      statusCountRows.forEach(r => { statusCounts[r.status] = parseInt(r.cnt); });

      const [todayFu, dueFu, total] = await Promise.all([
        query(`SELECT COUNT(*) as cnt FROM leads l ${where} AND DATE(l.next_followup_date) = ?`, [...params, today]),
        query(`SELECT COUNT(*) as cnt FROM leads l ${where} AND l.next_followup_date < ? AND l.next_followup_date IS NOT NULL`, [...params, today]),
        query(`SELECT COUNT(*) as cnt FROM leads l ${where}`, params),
      ]);
      todayFollowupCnt = todayFu[0].cnt;
      dueFollowupCnt = dueFu[0].cnt;
      totalLeadsCnt = total[0].cnt;

      dueLeads = await query(
        `SELECT l.id, l.full_name, l.mobile, l.status, l.next_followup_date, l.next_followup_time,
                p.name as project_name, u.name as assigned_name
         FROM leads l
         LEFT JOIN projects p ON l.project_id = p.id
         LEFT JOIN users u ON l.assigned_to = u.id
         ${where} AND l.next_followup_date <= ? AND l.next_followup_date IS NOT NULL
         ORDER BY l.next_followup_date ASC LIMIT 10`,
        [...params, today]
      );
    }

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
        todayFollowup: todayFollowupCnt,
        dueFollowup: dueFollowupCnt,
        totalLeads: totalLeadsCnt,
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

  if (user.role === 'staff') {
    const sid = parseInt(user.id);
    const trackJoin = `LEFT JOIN lead_staff_tracks my_track ON my_track.lead_id = l.id AND my_track.staff_id = ${sid}`;
    const scopeWhere = `l.project_id IN (${ph}) AND (l.assigned_to = ? OR my_track.id IS NOT NULL)`;
    const baseParams = [...projIds, user.id];

    const [statusRows, totalRows, dueRows, todayFuRows, dueLeadRows] = await Promise.all([
      query(
        `SELECT l.project_id, COALESCE(my_track.status, l.status) as eff_status, COUNT(*) as cnt
         FROM leads l ${trackJoin}
         WHERE ${scopeWhere}
         GROUP BY l.project_id, eff_status`,
        baseParams
      ),
      query(
        `SELECT l.project_id, COUNT(*) as cnt FROM leads l ${trackJoin} WHERE ${scopeWhere} GROUP BY l.project_id`,
        baseParams
      ),
      query(
        `SELECT l.project_id, COUNT(*) as cnt FROM leads l ${trackJoin}
         WHERE ${scopeWhere} AND COALESCE(my_track.next_followup_date, l.next_followup_date) < ? AND COALESCE(my_track.next_followup_date, l.next_followup_date) IS NOT NULL
         GROUP BY l.project_id`,
        [...baseParams, today]
      ),
      query(
        `SELECT l.project_id, COUNT(*) as cnt FROM leads l ${trackJoin}
         WHERE ${scopeWhere} AND DATE(COALESCE(my_track.next_followup_date, l.next_followup_date)) = ?
         GROUP BY l.project_id`,
        [...baseParams, today]
      ),
      query(
        `SELECT l.id, l.project_id, l.full_name, l.mobile,
                COALESCE(my_track.status, l.status) as status,
                COALESCE(my_track.next_followup_date, l.next_followup_date) as next_followup_date,
                COALESCE(my_track.next_followup_time, l.next_followup_time) as next_followup_time,
                u.name as assigned_name
         FROM leads l ${trackJoin}
         LEFT JOIN users u ON l.assigned_to = u.id
         WHERE ${scopeWhere} AND COALESCE(my_track.next_followup_date, l.next_followup_date) <= ? AND COALESCE(my_track.next_followup_date, l.next_followup_date) IS NOT NULL
         ORDER BY next_followup_date ASC`,
        [...baseParams, today]
      ),
    ]);

    const statusMap = {};
    statusRows.forEach(r => {
      if (!statusMap[r.project_id]) statusMap[r.project_id] = {};
      statusMap[r.project_id][r.eff_status] = parseInt(r.cnt);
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
      if (dueLeadsMap[r.project_id].length < 5) dueLeadsMap[r.project_id].push(r);
    });

    return projects.map(proj => {
      const sd = statusMap[proj.id] || {};
      const statusData = {};
      statuses.forEach(s => { statusData[s.name] = sd[s.name] || 0; });
      return {
        id: proj.id, name: proj.name, statusData,
        dueFollowup: dueMap[proj.id] || 0,
        todayFollowup: todayFuMap[proj.id] || 0,
        total: totalMap[proj.id] || 0,
        dueLeads: dueLeadsMap[proj.id] || [],
      };
    });
  }

  let extraWhere = '';
  let extraParams = [];

  if (user.role === 'manager') {
    extraWhere = ` AND (l.assigned_to = ? OR l.assigned_to IN (SELECT id FROM users WHERE manager_id = ? AND role = 'staff' AND status = 'active'))`;
    extraParams = [user.id, user.id];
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
    if (dueLeadsMap[r.project_id].length < 5) dueLeadsMap[r.project_id].push(r);
  });

  return projects.map(proj => {
    const sd = statusMap[proj.id] || {};
    const statusData = {};
    statuses.forEach(s => { statusData[s.name] = sd[s.name] || 0; });
    return {
      id: proj.id, name: proj.name, statusData,
      dueFollowup: dueMap[proj.id] || 0,
      todayFollowup: todayFuMap[proj.id] || 0,
      total: totalMap[proj.id] || 0,
      dueLeads: dueLeadsMap[proj.id] || [],
    };
  });
}

module.exports = router;
