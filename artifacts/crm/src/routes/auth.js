const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const csrf = require('csurf');
const rateLimit = require('express-rate-limit');
const { queryOne, query } = require('../db/connection');

const csrfProtection = csrf();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  skipSuccessfulRequests: true,
  handler: (req, res) => {
    req.flash('error', 'Too many login attempts. Please wait 15 minutes and try again.');
    res.redirect('/auth/login');
  },
  standardHeaders: true,
  legacyHeaders: false,
});

router.get('/login', csrfProtection, (req, res) => {
  if (req.session.user) return res.redirect('/dashboard');
  res.render('auth/login', { title: 'Login', csrfToken: req.csrfToken() });
});

// v1.0.5 — both branches now use 30 days. Combined with `rolling: true` on the
// session middleware, the cookie expiry refreshes on every request, so an
// active user effectively stays logged in until they log out or change password.
const REMEMBER_ME_AGE = 30 * 24 * 60 * 60 * 1000;
const DEFAULT_SESSION_AGE = 30 * 24 * 60 * 60 * 1000;

router.post('/login', loginLimiter, csrfProtection, async (req, res) => {
  const { email, password, remember } = req.body;
  if (!email || !password) {
    req.flash('error', 'Email and password are required.');
    return res.redirect('/auth/login');
  }
  try {
    const user = await queryOne(
      "SELECT * FROM users WHERE email = ? AND status = 'active' LIMIT 1",
      [email.trim().toLowerCase()]
    );
    if (!user) {
      req.flash('error', 'Invalid email or password.');
      return res.redirect('/auth/login');
    }
    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      req.flash('error', 'Invalid email or password.');
      return res.redirect('/auth/login');
    }
    const userProjects = await query('SELECT project_id FROM user_projects WHERE user_id = ?', [user.id]);
    const project_ids = userProjects.map(r => r.project_id);
    req.session.cookie.maxAge = remember ? REMEMBER_ME_AGE : DEFAULT_SESSION_AGE;
    req.session.user = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      project_id: user.project_id,
      project_ids: project_ids,
      manager_id: user.manager_id,
      // v1.0.5 — auto-invalidate session if the user's password is changed.
      // The middleware compares this to the current password_hash on every
      // request and destroys the session on mismatch.
      pw_fp: user.password_hash ? user.password_hash.slice(-12) : null,
    };
    req.flash('success', `Welcome back, ${user.name}!`);
    res.redirect('/dashboard');
  } catch (err) {
    console.error('Login error:', err);
    req.flash('error', 'Login failed. Please try again.');
    res.redirect('/auth/login');
  }
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/auth/login');
  });
});

router.get('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/auth/login');
  });
});

module.exports = router;
