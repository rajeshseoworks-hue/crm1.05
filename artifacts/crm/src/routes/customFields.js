const express = require('express');
const router = express.Router();
const { requireAdmin } = require('../middleware/auth');
const { query, queryOne, execute } = require('../db/connection');

router.get('/', requireAdmin, async (req, res) => {
  const fields = await query(`
    SELECT cf.*, p.name as project_name
    FROM lead_custom_fields cf
    LEFT JOIN projects p ON cf.project_id = p.id
    ORDER BY p.name, cf.sort_order, cf.id
  `);
  res.render('custom-fields/index', { title: 'Custom Fields', fields });
});

router.get('/new', requireAdmin, async (req, res) => {
  const projects = await query("SELECT id, name FROM projects ORDER BY name");
  res.render('custom-fields/form', { title: 'New Custom Field', field: null, projects });
});

router.post('/', requireAdmin, async (req, res) => {
  const { project_id, field_label, field_name, field_type, options, sort_order, status } = req.body;
  if (!project_id || !field_label || !field_name || !field_type) {
    req.flash('error', 'Project, label, name, and type are required.');
    return res.redirect('/custom-fields/new');
  }
  await execute(
    'INSERT INTO lead_custom_fields (project_id, field_label, field_name, field_type, options, sort_order, status) VALUES (?,?,?,?,?,?,?)',
    [project_id, field_label.trim(), field_name.trim().toLowerCase().replace(/\s+/g,'_'), field_type, options || null, sort_order || 0, status || 'active']
  );
  req.flash('success', 'Custom field created.');
  res.redirect('/custom-fields');
});

router.get('/:id/edit', requireAdmin, async (req, res) => {
  const field = await queryOne('SELECT * FROM lead_custom_fields WHERE id = ?', [req.params.id]);
  if (!field) { req.flash('error', 'Field not found.'); return res.redirect('/custom-fields'); }
  const projects = await query("SELECT id, name FROM projects ORDER BY name");
  res.render('custom-fields/form', { title: 'Edit Custom Field', field, projects });
});

router.post('/:id', requireAdmin, async (req, res) => {
  const { project_id, field_label, field_name, field_type, options, sort_order, status } = req.body;
  await execute(
    'UPDATE lead_custom_fields SET project_id=?,field_label=?,field_name=?,field_type=?,options=?,sort_order=?,status=? WHERE id=?',
    [project_id, field_label.trim(), field_name.trim().toLowerCase().replace(/\s+/g,'_'), field_type, options || null, sort_order || 0, status || 'active', req.params.id]
  );
  req.flash('success', 'Custom field updated.');
  res.redirect('/custom-fields');
});

router.post('/:id/toggle', requireAdmin, async (req, res) => {
  const field = await queryOne('SELECT id, status FROM lead_custom_fields WHERE id = ?', [req.params.id]);
  if (!field) { req.flash('error', 'Field not found.'); return res.redirect('/custom-fields'); }
  const newStatus = field.status === 'active' ? 'inactive' : 'active';
  await execute('UPDATE lead_custom_fields SET status = ? WHERE id = ?', [newStatus, field.id]);
  req.flash('success', `Field ${newStatus}.`);
  res.redirect('/custom-fields');
});

router.post('/:id/delete', requireAdmin, async (req, res) => {
  const field = await queryOne('SELECT id, field_label FROM lead_custom_fields WHERE id = ?', [req.params.id]);
  if (!field) { req.flash('error', 'Field not found.'); return res.redirect('/custom-fields'); }
  await execute('DELETE FROM lead_custom_field_values WHERE field_id = ?', [field.id]);
  await execute('DELETE FROM lead_custom_fields WHERE id = ?', [field.id]);
  req.flash('success', `Custom field "${field.field_label}" deleted along with all its data.`);
  res.redirect('/custom-fields');
});

module.exports = router;
