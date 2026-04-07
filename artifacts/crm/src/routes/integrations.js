const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { requireAdmin } = require('../middleware/auth');
const { query, queryOne, execute } = require('../db/connection');

const CONNECTORS = [
  { key: 'facebook', name: 'Facebook Lead Ads', icon: 'bi-facebook', color: '#1877F2', description: 'Receive leads from Facebook Lead Ads forms via webhook.' },
  { key: '99acres', name: '99acres', icon: 'bi-house-door-fill', color: '#E84C3D', description: 'Receive property enquiry leads from 99acres via webhook.' },
  { key: 'magicbricks', name: 'MagicBricks', icon: 'bi-building', color: '#E7403F', description: 'Receive property enquiry leads from MagicBricks via webhook.' },
  { key: 'housing', name: 'Housing', icon: 'bi-houses', color: '#00B98E', description: 'Receive property enquiry leads from Housing.com via webhook.' },
  { key: 'whatsapp', name: 'WhatsApp Business API', icon: 'bi-whatsapp', color: '#25D366', description: 'Capture WhatsApp Business API response events and link with leads.' }
];

router.get('/', requireAdmin, async (req, res) => {
  const rows = await query('SELECT * FROM integrations ORDER BY id');
  const intMap = {};
  rows.forEach(r => { intMap[r.source_key] = r; });

  const connectors = CONNECTORS.map(c => {
    const row = intMap[c.key] || null;
    return {
      ...c,
      id: row ? row.id : null,
      status: row ? row.status : 'not_connected',
      api_key: row ? row.api_key : null,
      last_sync_at: row ? row.last_sync_at : null,
      last_error: row ? row.last_error : null
    };
  });

  res.render('integrations/index', { title: 'Integrations', connectors });
});

router.get('/:key/configure', requireAdmin, async (req, res) => {
  const connector = CONNECTORS.find(c => c.key === req.params.key);
  if (!connector) {
    req.flash('error', 'Unknown integration.');
    return res.redirect('/integrations');
  }

  let integration = await queryOne('SELECT * FROM integrations WHERE source_key = ?', [connector.key]);

  const mappings = integration
    ? await query('SELECT im.*, p.name as project_name FROM integration_mappings im LEFT JOIN projects p ON p.id = im.project_id WHERE im.integration_id = ? ORDER BY im.id', [integration.id])
    : [];

  const projects = await query("SELECT id, name FROM projects WHERE status = 'active' ORDER BY name");
  const users = await query("SELECT id, name FROM users WHERE status = 'active' AND role IN ('manager','staff') ORDER BY name");

  const recentLogs = integration
    ? await query('SELECT * FROM integration_logs WHERE integration_id = ? ORDER BY created_at DESC LIMIT 20', [integration.id])
    : [];

  const webhookBase = process.env.REPL_SLUG
    ? `https://${process.env.REPLIT_DEV_DOMAIN || process.env.REPLIT_DOMAINS || 'your-domain.com'}`
    : (process.env.APP_URL || 'https://your-domain.com');

  res.render('integrations/configure', {
    title: `Configure ${connector.name}`,
    connector,
    integration,
    mappings,
    projects,
    users,
    recentLogs,
    webhookBase
  });
});

router.post('/:key/enable', requireAdmin, async (req, res) => {
  const connector = CONNECTORS.find(c => c.key === req.params.key);
  if (!connector) {
    req.flash('error', 'Unknown integration.');
    return res.redirect('/integrations');
  }

  let integration = await queryOne('SELECT * FROM integrations WHERE source_key = ?', [connector.key]);

  if (!integration) {
    const apiKey = crypto.randomBytes(24).toString('hex');
    await execute(
      'INSERT INTO integrations (source_key, source_name, status, api_key, settings) VALUES (?,?,?,?,?)',
      [connector.key, connector.name, 'connected', apiKey, '{}']
    );
    req.flash('success', `${connector.name} integration enabled.`);
  } else {
    await execute('UPDATE integrations SET status = ? WHERE id = ?', ['connected', integration.id]);
    req.flash('success', `${connector.name} integration re-enabled.`);
  }

  res.redirect(`/integrations/${connector.key}/configure`);
});

router.post('/:key/disable', requireAdmin, async (req, res) => {
  const connector = CONNECTORS.find(c => c.key === req.params.key);
  if (!connector) return res.redirect('/integrations');

  await execute("UPDATE integrations SET status = 'disabled' WHERE source_key = ?", [connector.key]);
  req.flash('success', `${connector.name} integration disabled.`);
  res.redirect('/integrations');
});

router.post('/:key/regenerate-key', requireAdmin, async (req, res) => {
  const connector = CONNECTORS.find(c => c.key === req.params.key);
  if (!connector) return res.redirect('/integrations');

  const newKey = crypto.randomBytes(24).toString('hex');
  await execute('UPDATE integrations SET api_key = ? WHERE source_key = ?', [newKey, connector.key]);
  req.flash('success', 'API key regenerated. Update your external webhook configurations.');
  res.redirect(`/integrations/${connector.key}/configure`);
});

router.post('/:key/mappings', requireAdmin, async (req, res) => {
  const connector = CONNECTORS.find(c => c.key === req.params.key);
  if (!connector) return res.redirect('/integrations');

  const integration = await queryOne('SELECT id FROM integrations WHERE source_key = ?', [connector.key]);
  if (!integration) {
    req.flash('error', 'Enable the integration first.');
    return res.redirect(`/integrations/${connector.key}/configure`);
  }

  const { external_ref, project_id, default_status, default_assigned_to } = req.body;
  if (!external_ref || !project_id) {
    req.flash('error', 'External reference and project are required.');
    return res.redirect(`/integrations/${connector.key}/configure`);
  }

  await execute(
    'INSERT INTO integration_mappings (integration_id, external_ref, project_id, default_status, default_assigned_to) VALUES (?,?,?,?,?)',
    [integration.id, external_ref.trim(), project_id, default_status || 'New Lead', default_assigned_to || null]
  );

  req.flash('success', 'Mapping added.');
  res.redirect(`/integrations/${connector.key}/configure`);
});

router.post('/:key/mappings/:mid/delete', requireAdmin, async (req, res) => {
  await execute('DELETE FROM integration_mappings WHERE id = ?', [req.params.mid]);
  req.flash('success', 'Mapping removed.');
  res.redirect(`/integrations/${req.params.key}/configure`);
});

module.exports = router;
module.exports.CONNECTORS = CONNECTORS;
