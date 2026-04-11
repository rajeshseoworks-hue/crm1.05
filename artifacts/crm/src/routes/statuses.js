const express = require('express');
const router = express.Router();
const { requireAdmin } = require('../middleware/auth');
const { query, queryOne, execute } = require('../db/connection');

router.get('/', requireAdmin, async (req, res) => {
  const statuses = await query('SELECT * FROM lead_statuses ORDER BY sort_order, id');
  res.render('statuses/index', { title: 'Lead Statuses', statuses });
});

router.get('/new', requireAdmin, (req, res) => {
  res.render('statuses/form', { title: 'New Status', editStatus: null });
});

router.post('/', requireAdmin, async (req, res) => {
  const { name, color, sort_order } = req.body;
  if (!name) { req.flash('error', 'Status name is required.'); return res.redirect('/statuses/new'); }
  try {
    const existing = await queryOne('SELECT id FROM lead_statuses WHERE name = ?', [name.trim()]);
    if (existing) { req.flash('error', 'Status name already exists.'); return res.redirect('/statuses/new'); }
    await execute('INSERT INTO lead_statuses (name, color, sort_order) VALUES (?,?,?)',
      [name.trim(), color || 'secondary', parseInt(sort_order) || 0]);
    req.flash('success', 'Status created.');
    res.redirect('/statuses');
  } catch (err) {
    console.error(err);
    req.flash('error', 'Failed to create status.');
    res.redirect('/statuses/new');
  }
});

router.get('/:id/edit', requireAdmin, async (req, res) => {
  const editStatus = await queryOne('SELECT * FROM lead_statuses WHERE id = ?', [req.params.id]);
  if (!editStatus) { req.flash('error', 'Status not found.'); return res.redirect('/statuses'); }
  res.render('statuses/form', { title: 'Edit Status', editStatus });
});

router.post('/:id', requireAdmin, async (req, res) => {
  const { name, color, sort_order } = req.body;
  const id = req.params.id;
  if (!name) { req.flash('error', 'Status name is required.'); return res.redirect(`/statuses/${id}/edit`); }
  try {
    const existing = await queryOne('SELECT id FROM lead_statuses WHERE name = ? AND id != ?', [name.trim(), id]);
    if (existing) { req.flash('error', 'Status name already exists.'); return res.redirect(`/statuses/${id}/edit`); }
    await execute('UPDATE lead_statuses SET name=?, color=?, sort_order=? WHERE id=?',
      [name.trim(), color || 'secondary', parseInt(sort_order) || 0, id]);
    req.flash('success', 'Status updated.');
    res.redirect('/statuses');
  } catch (err) {
    console.error(err);
    req.flash('error', 'Failed to update status.');
    res.redirect(`/statuses/${id}/edit`);
  }
});

router.post('/:id/toggle', requireAdmin, async (req, res) => {
  const s = await queryOne('SELECT id, status FROM lead_statuses WHERE id = ?', [req.params.id]);
  if (!s) { req.flash('error', 'Status not found.'); return res.redirect('/statuses'); }
  const newStatus = s.status === 'active' ? 'inactive' : 'active';
  await execute('UPDATE lead_statuses SET status = ? WHERE id = ?', [newStatus, s.id]);
  req.flash('success', `Status ${newStatus === 'active' ? 'activated' : 'deactivated'}.`);
  res.redirect('/statuses');
});

router.post('/:id/delete', requireAdmin, async (req, res) => {
  const s = await queryOne('SELECT id, name FROM lead_statuses WHERE id = ?', [req.params.id]);
  if (!s) { req.flash('error', 'Status not found.'); return res.redirect('/statuses'); }
  const inUse = await queryOne('SELECT id FROM leads WHERE status = ? LIMIT 1', [s.name]);
  if (inUse) {
    req.flash('error', `Cannot delete "${s.name}" — it is currently assigned to one or more leads. Deactivate it instead.`);
    return res.redirect('/statuses');
  }
  await execute('DELETE FROM lead_statuses WHERE id = ?', [s.id]);
  req.flash('success', `Status "${s.name}" deleted.`);
  res.redirect('/statuses');
});

module.exports = router;
