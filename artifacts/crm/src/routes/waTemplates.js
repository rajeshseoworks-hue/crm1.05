const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { query, queryOne, execute } = require('../db/connection');

const MAX_TEMPLATES = 10;

router.get('/', requireAuth, async (req, res) => {
  const templates = await query(
    'SELECT * FROM whatsapp_templates WHERE user_id = ? ORDER BY is_active DESC, created_at DESC',
    [req.session.user.id]
  );
  res.render('wa-templates/index', { title: 'WhatsApp Templates', templates, maxTemplates: MAX_TEMPLATES });
});

router.post('/', requireAuth, async (req, res) => {
  const { name, body, is_active } = req.body;
  if (!name || !body) {
    req.flash('error', 'Template name and message body are required.');
    return res.redirect('/wa-templates');
  }
  if (name.length > 100) {
    req.flash('error', 'Template name must be 100 characters or less.');
    return res.redirect('/wa-templates');
  }
  const count = await queryOne(
    'SELECT COUNT(*) as cnt FROM whatsapp_templates WHERE user_id = ?',
    [req.session.user.id]
  );
  if (parseInt(count.cnt || count.count || '0') >= MAX_TEMPLATES) {
    req.flash('error', `You can save a maximum of ${MAX_TEMPLATES} templates.`);
    return res.redirect('/wa-templates');
  }
  if (is_active === '1') {
    await execute('UPDATE whatsapp_templates SET is_active = false WHERE user_id = ?', [req.session.user.id]);
  }
  await execute(
    'INSERT INTO whatsapp_templates (user_id, name, body, is_active) VALUES (?, ?, ?, ?)',
    [req.session.user.id, name.trim(), body.trim(), is_active === '1']
  );
  delete req.session._waTpl; delete req.session._waTplAt;
  req.flash('success', 'Template saved.');
  res.redirect('/wa-templates');
});

router.post('/:id/update', requireAuth, async (req, res) => {
  const tpl = await queryOne(
    'SELECT * FROM whatsapp_templates WHERE id = ? AND user_id = ?',
    [req.params.id, req.session.user.id]
  );
  if (!tpl) {
    req.flash('error', 'Template not found.');
    return res.redirect('/wa-templates');
  }
  const { name, body, is_active } = req.body;
  if (!name || !body) {
    req.flash('error', 'Template name and message body are required.');
    return res.redirect('/wa-templates');
  }
  if (is_active === '1') {
    await execute('UPDATE whatsapp_templates SET is_active = false WHERE user_id = ?', [req.session.user.id]);
  }
  await execute(
    'UPDATE whatsapp_templates SET name = ?, body = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?',
    [name.trim(), body.trim(), is_active === '1', req.params.id, req.session.user.id]
  );
  delete req.session._waTpl; delete req.session._waTplAt;
  req.flash('success', 'Template updated.');
  res.redirect('/wa-templates');
});

router.post('/:id/set-active', requireAuth, async (req, res) => {
  const tpl = await queryOne(
    'SELECT * FROM whatsapp_templates WHERE id = ? AND user_id = ?',
    [req.params.id, req.session.user.id]
  );
  if (!tpl) {
    req.flash('error', 'Template not found.');
    return res.redirect('/wa-templates');
  }
  await execute('UPDATE whatsapp_templates SET is_active = false WHERE user_id = ?', [req.session.user.id]);
  await execute('UPDATE whatsapp_templates SET is_active = true WHERE id = ? AND user_id = ?', [req.params.id, req.session.user.id]);
  delete req.session._waTpl; delete req.session._waTplAt;
  req.flash('success', 'Template set as active.');
  res.redirect('/wa-templates');
});

router.post('/:id/delete', requireAuth, async (req, res) => {
  await execute(
    'DELETE FROM whatsapp_templates WHERE id = ? AND user_id = ?',
    [req.params.id, req.session.user.id]
  );
  delete req.session._waTpl; delete req.session._waTplAt;
  req.flash('success', 'Template deleted.');
  res.redirect('/wa-templates');
});

module.exports = router;
