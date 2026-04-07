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

    const statusCounts = {};
    for (const s of statuses) {
      const row = await query(`SELECT COUNT(*) as cnt FROM leads l ${baseWhere} AND l.status = ?`, [...baseParams, s.name]);
      statusCounts[s.name] = parseInt(row[0].cnt);
    }

    const [todayFollowup, dueFollowup] = await Promise.all([
      query(`SELECT COUNT(*) as cnt FROM leads l ${baseWhere} AND DATE(l.next_followup_date) = ?`, [...baseParams, today]),
      query(`SELECT COUNT(*) as cnt FROM leads l ${baseWhere} AND l.next_followup_date < ? AND l.next_followup_date IS NOT NULL`, [...baseParams, today]),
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

    if (user.role === 'admin') {
      const projects = await query("SELECT id, name FROM projects WHERE status = 'active' ORDER BY name ASC", []);
      projectCards = await buildProjectCards(projects, statuses, today);
    } else if (user.role === 'manager') {
      const pids = user.project_ids && user.project_ids.length ? user.project_ids : (user.project_id ? [user.project_id] : []);
      if (pids.length) {
        const ph = pids.map(() => '?').join(',');
        const projects = await query(`SELECT id, name FROM projects WHERE id IN (${ph}) AND status = 'active' ORDER BY name ASC`, pids);
        projectCards = await buildProjectCards(projects, statuses, today);
      }
    }

    res.render('dashboard/index', {
      title: 'Dashboard',
      statuses,
      statusCounts,
      stats: {
        todayFollowup: todayFollowup[0].cnt,
        dueFollowup: dueFollowup[0].cnt,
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

async function buildProjectCards(projects, statuses, today) {
  const projectStatPromises = projects.map(async (proj) => {
    const pw = 'WHERE l.project_id = ?';
    const pp = [proj.id];

    const statusData = {};
    for (const s of statuses) {
      const row = await query(`SELECT COUNT(*) as cnt FROM leads l ${pw} AND l.status = ?`, [...pp, s.name]);
      statusData[s.name] = parseInt(row[0].cnt);
    }

    const [pDue, pTodayFu, pTotal] = await Promise.all([
      query(`SELECT COUNT(*) as cnt FROM leads l ${pw} AND l.next_followup_date < ? AND l.next_followup_date IS NOT NULL`, [...pp, today]),
      query(`SELECT COUNT(*) as cnt FROM leads l ${pw} AND DATE(l.next_followup_date) = ?`, [...pp, today]),
      query(`SELECT COUNT(*) as cnt FROM leads l ${pw}`, pp),
    ]);

    return {
      id: proj.id,
      name: proj.name,
      statusData,
      dueFollowup: pDue[0].cnt,
      todayFollowup: pTodayFu[0].cnt,
      total: pTotal[0].cnt,
    };
  });

  return Promise.all(projectStatPromises);
}

module.exports = router;
