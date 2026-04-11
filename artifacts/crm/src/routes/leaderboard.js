const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { query } = require('../db/connection');

router.get('/', requireAuth, async (req, res) => {
  const user = req.session.user;
  if (user.role === 'staff') {
    req.flash('error', 'Access denied.');
    return res.redirect('/dashboard');
  }

  const { date } = req.query;
  const today = date || new Date().toISOString().split('T')[0];

  try {
    let staffQuery, staffParams;
    if (user.role === 'admin') {
      staffQuery = "SELECT id, name, role FROM users WHERE role IN ('staff','manager') AND status = 'active' ORDER BY role DESC, name";
      staffParams = [];
    } else {
      staffQuery = "SELECT id, name, role FROM users WHERE status = 'active' AND (id = ? OR (manager_id = ? AND role = 'staff')) ORDER BY role DESC, name";
      staffParams = [user.id, user.id];
    }
    const staff = await query(staffQuery, staffParams);

    if (!staff.length) {
      return res.render('leaderboard', { title: 'Daily Leaderboard', leaderboard: [], date: today });
    }

    const staffIds = staff.map(s => s.id);
    const ph = staffIds.map(() => '?').join(',');

    const callRows = await query(
      `SELECT user_id, COUNT(*) as cnt FROM lead_call_logs WHERE user_id IN (${ph}) AND DATE(created_at) = ? GROUP BY user_id`,
      [...staffIds, today]
    );
    const callMap = {};
    callRows.forEach(r => { callMap[r.user_id] = parseInt(r.cnt || 0); });

    const actRows = await query(
      `SELECT user_id, action, COUNT(*) as cnt FROM lead_activity_logs WHERE user_id IN (${ph}) AND DATE(created_at) = ? AND action IN ('Follow-up Set','Remark Added','Status Changed') GROUP BY user_id, action`,
      [...staffIds, today]
    );
    const followupMap = {}, remarkMap = {}, statusMap = {};
    actRows.forEach(r => {
      const uid = r.user_id;
      if (r.action === 'Follow-up Set') followupMap[uid] = parseInt(r.cnt || 0);
      if (r.action === 'Remark Added') remarkMap[uid] = parseInt(r.cnt || 0);
      if (r.action === 'Status Changed') statusMap[uid] = parseInt(r.cnt || 0);
    });

    const visitRows = await query(
      `SELECT user_id, action, COUNT(*) as cnt FROM lead_activity_logs WHERE user_id IN (${ph}) AND DATE(created_at) = ? AND action LIKE 'Visit%' GROUP BY user_id, action`,
      [...staffIds, today]
    );
    const visitPlanMap = {}, visitDoneMap = {};
    visitRows.forEach(r => {
      const uid = r.user_id;
      const cnt = parseInt(r.cnt || 0);
      if (r.action === 'Visit Done') visitDoneMap[uid] = (visitDoneMap[uid] || 0) + cnt;
      else visitPlanMap[uid] = (visitPlanMap[uid] || 0) + cnt;
    });

    const leaderboard = staff.map(s => ({
      id: s.id,
      name: s.name,
      role: s.role,
      calls: callMap[s.id] || 0,
      remarks: remarkMap[s.id] || 0,
      followups: followupMap[s.id] || 0,
      visits_planned: visitPlanMap[s.id] || 0,
      visits_done: visitDoneMap[s.id] || 0,
      total: (callMap[s.id] || 0) + (remarkMap[s.id] || 0) + (followupMap[s.id] || 0) + (visitPlanMap[s.id] || 0) + (visitDoneMap[s.id] || 0)
    }));

    leaderboard.sort((a, b) => b.total - a.total || b.calls - a.calls);

    res.render('leaderboard', { title: 'Daily Leaderboard', leaderboard, date: today });
  } catch (err) {
    console.error('Leaderboard error:', err);
    req.flash('error', 'Failed to load leaderboard.');
    res.redirect('/dashboard');
  }
});

module.exports = router;
