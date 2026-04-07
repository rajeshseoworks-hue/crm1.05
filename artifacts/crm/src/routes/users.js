const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const { requireAdmin, requireManagerOrAdmin } = require('../middleware/auth');
const { query, queryOne, execute } = require('../db/connection');

router.get('/', requireManagerOrAdmin, async (req, res) => {
  const user = req.session.user;
  let users;
  if (user.role === 'admin') {
    users = await query(`
      SELECT u.id, u.name, u.email, u.phone, u.role, u.status, u.created_at,
             p.name as project_name, m.name as manager_name,
             (SELECT COUNT(*) FROM leads WHERE assigned_to = u.id) as lead_count
      FROM users u
      LEFT JOIN projects p ON u.project_id = p.id
      LEFT JOIN users m ON u.manager_id = m.id
      ORDER BY u.role, u.name
    `);
  } else {
    users = await query(`
      SELECT u.id, u.name, u.email, u.phone, u.role, u.status, u.created_at,
             p.name as project_name,
             (SELECT COUNT(*) FROM leads WHERE assigned_to = u.id) as lead_count
      FROM users u
      LEFT JOIN projects p ON u.project_id = p.id
      WHERE u.manager_id = ? OR u.id = ?
      ORDER BY u.role, u.name
    `, [user.id, user.id]);
  }

  for (const u of users) {
    const ups = await query('SELECT p.name FROM user_projects up JOIN projects p ON p.id = up.project_id WHERE up.user_id = ? ORDER BY p.name', [u.id]);
    u.project_names = ups.map(r => r.name);
  }

  res.render('users/index', { title: 'Users', users });
});

router.get('/new', requireAdmin, async (req, res) => {
  const projects = await query("SELECT id, name FROM projects WHERE status = 'active' ORDER BY name");
  const managers = await query("SELECT id, name FROM users WHERE role = 'manager' AND status = 'active' ORDER BY name");
  res.render('users/form', { title: 'New User', editUser: null, projects, managers, userProjectIds: [] });
});

router.post('/', requireAdmin, async (req, res) => {
  const { name, email, phone, password, role, project_id, manager_id, status } = req.body;
  let projectIds = req.body.project_ids || [];
  if (!Array.isArray(projectIds)) projectIds = [projectIds];
  projectIds = projectIds.filter(Boolean).map(Number);

  if (!name || !email || !password || !role) {
    req.flash('error', 'Name, email, password, and role are required.');
    return res.redirect('/users/new');
  }
  try {
    const existing = await queryOne('SELECT id FROM users WHERE email = ?', [email.toLowerCase()]);
    if (existing) {
      req.flash('error', 'Email already in use.');
      return res.redirect('/users/new');
    }
    const hash = await bcrypt.hash(password, 10);
    const primaryProject = projectIds.length ? projectIds[0] : (project_id || null);
    const [result] = await execute(
      'INSERT INTO users (name, email, phone, password_hash, role, project_id, manager_id, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [name.trim(), email.trim().toLowerCase(), phone || null, hash, role, primaryProject, manager_id || null, status || 'active']
    );
    const userId = result.insertId;

    for (const pid of projectIds) {
      await execute('INSERT IGNORE INTO user_projects (user_id, project_id) VALUES (?,?)', [userId, pid]);
    }

    req.flash('success', 'User created successfully.');
    res.redirect('/users');
  } catch (err) {
    console.error(err);
    req.flash('error', 'Failed to create user.');
    res.redirect('/users/new');
  }
});

router.get('/:id/edit', requireAdmin, async (req, res) => {
  const editUser = await queryOne('SELECT id, name, email, phone, role, project_id, manager_id, status FROM users WHERE id = ?', [req.params.id]);
  if (!editUser) { req.flash('error', 'User not found.'); return res.redirect('/users'); }
  const projects = await query("SELECT id, name FROM projects WHERE status = 'active' ORDER BY name");
  const managers = await query("SELECT id, name FROM users WHERE role = 'manager' AND status = 'active' ORDER BY name");
  const ups = await query('SELECT project_id FROM user_projects WHERE user_id = ?', [editUser.id]);
  const userProjectIds = ups.map(r => r.project_id);
  res.render('users/form', { title: 'Edit User', editUser, projects, managers, userProjectIds });
});

router.post('/:id', requireAdmin, async (req, res) => {
  const { name, email, phone, password, role, project_id, manager_id, status } = req.body;
  let projectIds = req.body.project_ids || [];
  if (!Array.isArray(projectIds)) projectIds = [projectIds];
  projectIds = projectIds.filter(Boolean).map(Number);
  const id = req.params.id;

  if (!name || !email || !role) {
    req.flash('error', 'Name, email, and role are required.');
    return res.redirect(`/users/${id}/edit`);
  }
  try {
    const existing = await queryOne('SELECT id FROM users WHERE email = ? AND id != ?', [email.toLowerCase(), id]);
    if (existing) {
      req.flash('error', 'Email already in use.'); return res.redirect(`/users/${id}/edit`);
    }
    const primaryProject = projectIds.length ? projectIds[0] : (project_id || null);
    if (password && password.trim() !== '') {
      const hash = await bcrypt.hash(password, 10);
      await execute(
        'UPDATE users SET name=?, email=?, phone=?, password_hash=?, role=?, project_id=?, manager_id=?, status=? WHERE id=?',
        [name.trim(), email.trim().toLowerCase(), phone || null, hash, role, primaryProject, manager_id || null, status || 'active', id]
      );
    } else {
      await execute(
        'UPDATE users SET name=?, email=?, phone=?, role=?, project_id=?, manager_id=?, status=? WHERE id=?',
        [name.trim(), email.trim().toLowerCase(), phone || null, role, primaryProject, manager_id || null, status || 'active', id]
      );
    }

    await execute('DELETE FROM user_projects WHERE user_id = ?', [id]);
    for (const pid of projectIds) {
      await execute('INSERT INTO user_projects (user_id, project_id) VALUES (?,?)', [id, pid]);
    }

    req.flash('success', 'User updated successfully.');
    res.redirect('/users');
  } catch (err) {
    console.error(err);
    req.flash('error', 'Failed to update user.');
    res.redirect(`/users/${id}/edit`);
  }
});

router.post('/:id/toggle', requireAdmin, async (req, res) => {
  const u = await queryOne('SELECT id, status FROM users WHERE id = ?', [req.params.id]);
  if (!u) { req.flash('error', 'User not found.'); return res.redirect('/users'); }
  const newStatus = u.status === 'active' ? 'inactive' : 'active';
  await execute('UPDATE users SET status = ? WHERE id = ?', [newStatus, u.id]);
  req.flash('success', `User ${newStatus === 'active' ? 'activated' : 'deactivated'}.`);
  res.redirect('/users');
});

module.exports = router;
