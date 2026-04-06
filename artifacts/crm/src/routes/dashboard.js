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
      where = 'WHERE l.project_id = ?';
      params = [user.project_id];
    } else if (user.role === 'staff') {
      where = 'WHERE l.assigned_to = ?';
      params = [user.id];
    }

    const today = new Date().toISOString().split('T')[0];

    const countQuery = (condition) => {
      const w = where ? `${where} AND ${condition}` : `WHERE ${condition}`;
      return query(`SELECT COUNT(*) as cnt FROM leads l ${w}`, params.length ? [...params] : []);
    };
    const countAll = (condition) => {
      const w = where ? `${where} AND ${condition}` : `WHERE ${condition}`;
      return query(`SELECT COUNT(*) as cnt FROM leads l ${w}`, params.length ? [...params] : []);
    };

    const baseWhere = where || 'WHERE 1=1';
    const baseParams = [...params];

    const [newLeads, todayFollowup, dueFollowup, hotClients, visitProspects, visitDone, bookings] = await Promise.all([
      query(`SELECT COUNT(*) as cnt FROM leads l ${baseWhere} AND l.status = 'New Lead'`, [...baseParams]),
      query(`SELECT COUNT(*) as cnt FROM leads l ${baseWhere} AND DATE(l.next_followup_date) = ?`, [...baseParams, today]),
      query(`SELECT COUNT(*) as cnt FROM leads l ${baseWhere} AND l.next_followup_date < ? AND l.next_followup_date IS NOT NULL`, [...baseParams, today]),
      query(`SELECT COUNT(*) as cnt FROM leads l ${baseWhere} AND l.status = 'HOT Client'`, [...baseParams]),
      query(`SELECT COUNT(*) as cnt FROM leads l ${baseWhere} AND l.status = 'Visit Planned'`, [...baseParams]),
      query(`SELECT COUNT(*) as cnt FROM leads l ${baseWhere} AND l.status = 'Visit Done'`, [...baseParams]),
      query(`SELECT COUNT(*) as cnt FROM leads l ${baseWhere} AND l.status = 'Booked'`, [...baseParams]),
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

    res.render('dashboard/index', {
      title: 'Dashboard',
      stats: {
        newLeads: newLeads[0].cnt,
        todayFollowup: todayFollowup[0].cnt,
        dueFollowup: dueFollowup[0].cnt,
        hotClients: hotClients[0].cnt,
        visitProspects: visitProspects[0].cnt,
        visitDone: visitDone[0].cnt,
        bookings: bookings[0].cnt,
      },
      dueLeads
    });
  } catch (err) {
    console.error('Dashboard error:', err);
    req.flash('error', 'Failed to load dashboard.');
    res.render('dashboard/index', { title: 'Dashboard', stats: {}, dueLeads: [] });
  }
});

module.exports = router;
