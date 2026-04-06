const express = require('express');
const router = express.Router();
const { requireAdmin } = require('../middleware/auth');
const { query, queryOne, execute } = require('../db/connection');

router.get('/', requireAdmin, async (req, res) => {
  const projects = await query(`
    SELECT p.*, u.name as manager_name
    FROM projects p
    LEFT JOIN users u ON p.manager_id = u.id
    ORDER BY p.name ASC
  `);
  res.render('projects/index', { title: 'Projects', projects });
});

router.get('/new', requireAdmin, async (req, res) => {
  const managers = await query("SELECT id, name FROM users WHERE role = 'manager' AND status = 'active' ORDER BY name");
  res.render('projects/form', { title: 'New Project', project: null, managers });
});

router.post('/', requireAdmin, async (req, res) => {
  const { name, slug, manager_id, status } = req.body;
  if (!name || !slug) {
    req.flash('error', 'Name and slug are required.');
    return res.redirect('/projects/new');
  }
  try {
    const existing = await queryOne('SELECT id FROM projects WHERE slug = ?', [slug]);
    if (existing) {
      req.flash('error', 'A project with this slug already exists.');
      return res.redirect('/projects/new');
    }
    const [result] = await execute(
      'INSERT INTO projects (name, slug, manager_id, status) VALUES (?, ?, ?, ?)',
      [name.trim(), slug.trim().toLowerCase(), manager_id || null, status || 'active']
    );
    if (manager_id) {
      await execute('UPDATE users SET project_id = ? WHERE id = ?', [result.insertId, manager_id]);
    }
    req.flash('success', 'Project created successfully.');
    res.redirect('/projects');
  } catch (err) {
    console.error(err);
    req.flash('error', 'Failed to create project.');
    res.redirect('/projects/new');
  }
});

router.get('/:id/edit', requireAdmin, async (req, res) => {
  const project = await queryOne('SELECT * FROM projects WHERE id = ?', [req.params.id]);
  if (!project) { req.flash('error', 'Project not found.'); return res.redirect('/projects'); }
  const managers = await query("SELECT id, name FROM users WHERE role = 'manager' AND status = 'active' ORDER BY name");
  res.render('projects/form', { title: 'Edit Project', project, managers });
});

router.post('/:id', requireAdmin, async (req, res) => {
  const { name, slug, manager_id, status } = req.body;
  const id = req.params.id;
  if (!name || !slug) {
    req.flash('error', 'Name and slug are required.');
    return res.redirect(`/projects/${id}/edit`);
  }
  try {
    const existing = await queryOne('SELECT id FROM projects WHERE slug = ? AND id != ?', [slug, id]);
    if (existing) {
      req.flash('error', 'A project with this slug already exists.');
      return res.redirect(`/projects/${id}/edit`);
    }
    const old = await queryOne('SELECT manager_id FROM projects WHERE id = ?', [id]);
    await execute(
      'UPDATE projects SET name = ?, slug = ?, manager_id = ?, status = ? WHERE id = ?',
      [name.trim(), slug.trim().toLowerCase(), manager_id || null, status || 'active', id]
    );
    if (old && old.manager_id && old.manager_id != manager_id) {
      await execute('UPDATE users SET project_id = NULL WHERE id = ? AND project_id = ?', [old.manager_id, id]);
    }
    if (manager_id) {
      await execute('UPDATE users SET project_id = ? WHERE id = ?', [id, manager_id]);
    }
    req.flash('success', 'Project updated successfully.');
    res.redirect('/projects');
  } catch (err) {
    console.error(err);
    req.flash('error', 'Failed to update project.');
    res.redirect(`/projects/${id}/edit`);
  }
});

router.post('/:id/toggle', requireAdmin, async (req, res) => {
  const project = await queryOne('SELECT id, status FROM projects WHERE id = ?', [req.params.id]);
  if (!project) { req.flash('error', 'Project not found.'); return res.redirect('/projects'); }
  const newStatus = project.status === 'active' ? 'inactive' : 'active';
  await execute('UPDATE projects SET status = ? WHERE id = ?', [newStatus, project.id]);
  req.flash('success', `Project ${newStatus === 'active' ? 'activated' : 'deactivated'}.`);
  res.redirect('/projects');
});

module.exports = router;
