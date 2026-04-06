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

    let projectCards = [];

    if (user.role === 'admin') {
      const projects = await query("SELECT id, name FROM projects WHERE status = 'active' ORDER BY name ASC", []);

      const projectStatPromises = projects.map(async (proj) => {
        const pw = 'WHERE l.project_id = ?';
        const pp = [proj.id];
        const [pNew, pContacted, pInterested, pNotInterested, pHot, pVisitPlanned, pVisitDone, pBooked, pDue, pTodayFu, pTotal] = await Promise.all([
          query(`SELECT COUNT(*) as cnt FROM leads l ${pw} AND l.status = 'New Lead'`, pp),
          query(`SELECT COUNT(*) as cnt FROM leads l ${pw} AND l.status = 'Contacted'`, pp),
          query(`SELECT COUNT(*) as cnt FROM leads l ${pw} AND l.status = 'Interested'`, pp),
          query(`SELECT COUNT(*) as cnt FROM leads l ${pw} AND l.status = 'Not Interested'`, pp),
          query(`SELECT COUNT(*) as cnt FROM leads l ${pw} AND l.status = 'HOT Client'`, pp),
          query(`SELECT COUNT(*) as cnt FROM leads l ${pw} AND l.status = 'Visit Planned'`, pp),
          query(`SELECT COUNT(*) as cnt FROM leads l ${pw} AND l.status = 'Visit Done'`, pp),
          query(`SELECT COUNT(*) as cnt FROM leads l ${pw} AND l.status = 'Booked'`, pp),
          query(`SELECT COUNT(*) as cnt FROM leads l ${pw} AND l.next_followup_date < ? AND l.next_followup_date IS NOT NULL`, [...pp, today]),
          query(`SELECT COUNT(*) as cnt FROM leads l ${pw} AND DATE(l.next_followup_date) = ?`, [...pp, today]),
          query(`SELECT COUNT(*) as cnt FROM leads l ${pw}`, pp),
        ]);

        return {
          id: proj.id,
          name: proj.name,
          newLeads: pNew[0].cnt,
          contacted: pContacted[0].cnt,
          interested: pInterested[0].cnt,
          notInterested: pNotInterested[0].cnt,
          hotClients: pHot[0].cnt,
          visitPlanned: pVisitPlanned[0].cnt,
          visitDone: pVisitDone[0].cnt,
          booked: pBooked[0].cnt,
          dueFollowup: pDue[0].cnt,
          todayFollowup: pTodayFu[0].cnt,
          total: pTotal[0].cnt,
        };
      });

      projectCards = await Promise.all(projectStatPromises);
    }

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
      dueLeads,
      projectCards
    });
  } catch (err) {
    console.error('Dashboard error:', err);
    req.flash('error', 'Failed to load dashboard.');
    res.render('dashboard/index', { title: 'Dashboard', stats: {}, dueLeads: [], projectCards: [] });
  }
});

module.exports = router;
