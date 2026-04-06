const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const { requireAuth } = require('../middleware/auth');
const { queryOne, execute } = require('../db/connection');

router.get('/', requireAuth, async (req, res) => {
  const profile = await queryOne('SELECT id, name, email, phone, role, status, created_at FROM users WHERE id = ?', [req.session.user.id]);
  res.render('profile/index', { title: 'My Profile', profile });
});

router.post('/change-password', requireAuth, async (req, res) => {
  const { current_password, new_password, confirm_password } = req.body;
  if (!current_password || !new_password || !confirm_password) {
    req.flash('error', 'All fields are required.');
    return res.redirect('/profile');
  }
  if (new_password !== confirm_password) {
    req.flash('error', 'New passwords do not match.');
    return res.redirect('/profile');
  }
  if (new_password.length < 6) {
    req.flash('error', 'Password must be at least 6 characters.');
    return res.redirect('/profile');
  }
  try {
    const user = await queryOne('SELECT password_hash FROM users WHERE id = ?', [req.session.user.id]);
    const match = await bcrypt.compare(current_password, user.password_hash);
    if (!match) {
      req.flash('error', 'Current password is incorrect.');
      return res.redirect('/profile');
    }
    const hash = await bcrypt.hash(new_password, 10);
    await execute('UPDATE users SET password_hash = ? WHERE id = ?', [hash, req.session.user.id]);
    req.flash('success', 'Password changed successfully.');
    res.redirect('/profile');
  } catch (err) {
    console.error(err);
    req.flash('error', 'Failed to change password.');
    res.redirect('/profile');
  }
});

module.exports = router;
