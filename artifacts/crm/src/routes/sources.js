const express = require('express');
const router = express.Router();
const { requireAdmin } = require('../middleware/auth');
const { query, queryOne, execute } = require('../db/connection');

router.get('/', requireAdmin, async (req, res) => {
  const sources = await query('SELECT * FROM lead_sources ORDER BY name');
  res.render('sources/index', { title: 'Lead Sources', sources });
});

router.get('/new', requireAdmin, (req, res) => {
  res.render('sources/form', { title: 'New Source', editSource: null });
});

router.post('/', requireAdmin, async (req, res) => {
  const { name } = req.body;
  if (!name) { req.flash('error', 'Source name is required.'); return res.redirect('/sources/new'); }
  try {
    const existing = await queryOne('SELECT id FROM lead_sources WHERE name = ?', [name.trim()]);
    if (existing) { req.flash('error', 'Source name already exists.'); return res.redirect('/sources/new'); }
    await execute('INSERT INTO lead_sources (name) VALUES (?)', [name.trim()]);
    req.flash('success', 'Source created.');
    res.redirect('/sources');
  } catch (err) {
    console.error(err);
    req.flash('error', 'Failed to create source.');
    res.redirect('/sources/new');
  }
});

router.get('/:id/edit', requireAdmin, async (req, res) => {
  const editSource = await queryOne('SELECT * FROM lead_sources WHERE id = ?', [req.params.id]);
  if (!editSource) { req.flash('error', 'Source not found.'); return res.redirect('/sources'); }
  res.render('sources/form', { title: 'Edit Source', editSource });
});

router.post('/:id', requireAdmin, async (req, res) => {
  const { name } = req.body;
  const id = req.params.id;
  if (!name) { req.flash('error', 'Source name is required.'); return res.redirect(`/sources/${id}/edit`); }
  try {
    const existing = await queryOne('SELECT id FROM lead_sources WHERE name = ? AND id != ?', [name.trim(), id]);
    if (existing) { req.flash('error', 'Source name already exists.'); return res.redirect(`/sources/${id}/edit`); }
    await execute('UPDATE lead_sources SET name=? WHERE id=?', [name.trim(), id]);
    req.flash('success', 'Source updated.');
    res.redirect('/sources');
  } catch (err) {
    console.error(err);
    req.flash('error', 'Failed to update source.');
    res.redirect(`/sources/${id}/edit`);
  }
});

router.post('/:id/toggle', requireAdmin, async (req, res) => {
  const s = await queryOne('SELECT id, status FROM lead_sources WHERE id = ?', [req.params.id]);
  if (!s) { req.flash('error', 'Source not found.'); return res.redirect('/sources'); }
  const newStatus = s.status === 'active' ? 'inactive' : 'active';
  await execute('UPDATE lead_sources SET status = ? WHERE id = ?', [newStatus, s.id]);
  req.flash('success', `Source ${newStatus === 'active' ? 'activated' : 'deactivated'}.`);
  res.redirect('/sources');
});

router.post('/:id/delete', requireAdmin, async (req, res) => {
  const s = await queryOne('SELECT id, name FROM lead_sources WHERE id = ?', [req.params.id]);
  if (!s) { req.flash('error', 'Source not found.'); return res.redirect('/sources'); }
  const inUse = await queryOne('SELECT id FROM leads WHERE source = ? LIMIT 1', [s.name]);
  if (inUse) {
    req.flash('error', `Cannot delete "${s.name}" — it is used by one or more leads. Deactivate it instead.`);
    return res.redirect('/sources');
  }
  await execute('DELETE FROM lead_sources WHERE id = ?', [s.id]);
  req.flash('success', `Source "${s.name}" deleted.`);
  res.redirect('/sources');
});

module.exports = router;
