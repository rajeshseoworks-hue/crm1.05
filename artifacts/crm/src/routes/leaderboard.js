const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { query } = require('../db/connection');

// v1.0.4 — Simplified leaderboard.
// Score = (Calls * 1) + (Visits Done * 10).
// Only call log entries and "Visit Done" activity rows are counted.

router.get('/', requireAuth, async (req, res) => {
  const user = req.session.user;
  if (user.role === 'staff') {
    req.flash('error', 'Access denied.');
    return res.redirect('/dashboard');
  }

  const { date_from, date_to, preset } = req.query;
  const today = new Date().toISOString().split('T')[0];

  let fromDate = date_from || today;
  let toDate = date_to || today;
  let activePreset = preset || 'today';

  if (preset === 'today') { fromDate = today; toDate = today; }
  else if (preset === 'week') {
    const d = new Date(); d.setDate(d.getDate() - d.getDay() + 1);
    fromDate = d.toISOString().split('T')[0];
    toDate = today;
  }
  else if (preset === 'month') {
    fromDate = today.slice(0, 8) + '01';
    toDate = today;
  }
  else if (preset === 'custom' || (date_from && date_to)) {
    activePreset = 'custom';
  }

  if (fromDate > toDate) toDate = fromDate;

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
      return res.render('leaderboard', { title: 'Leaderboard', leaderboard: [], fromDate, toDate, activePreset });
    }

    const staffIds = staff.map(s => s.id);
    const ph = staffIds.map(() => '?').join(',');

    const callRows = await query(
      `SELECT user_id, COUNT(*) as cnt FROM lead_call_logs
       WHERE user_id IN (${ph}) AND DATE(created_at) BETWEEN ? AND ?
       GROUP BY user_id`,
      [...staffIds, fromDate, toDate]
    );
    const callMap = {};
    callRows.forEach(r => { callMap[r.user_id] = parseInt(r.cnt || 0); });

    const visitRows = await query(
      `SELECT user_id, COUNT(*) as cnt FROM lead_activity_logs
       WHERE user_id IN (${ph}) AND action='Visit Done'
         AND DATE(created_at) BETWEEN ? AND ?
       GROUP BY user_id`,
      [...staffIds, fromDate, toDate]
    );
    const visitDoneMap = {};
    visitRows.forEach(r => { visitDoneMap[r.user_id] = parseInt(r.cnt || 0); });

    const leaderboard = staff.map(s => {
      const calls = callMap[s.id] || 0;
      const visits = visitDoneMap[s.id] || 0;
      return {
        id: s.id,
        name: s.name,
        role: s.role,
        calls,
        visits_done: visits,
        score: (calls * 1) + (visits * 10),
      };
    });

    leaderboard.sort((a, b) => b.score - a.score || b.visits_done - a.visits_done || b.calls - a.calls);

    res.render('leaderboard', { title: 'Leaderboard', leaderboard, fromDate, toDate, activePreset });
  } catch (err) {
    console.error('Leaderboard error:', err);
    req.flash('error', 'Failed to load leaderboard.');
    res.redirect('/dashboard');
  }
});

module.exports = router;
