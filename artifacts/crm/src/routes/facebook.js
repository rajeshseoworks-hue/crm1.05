const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { requireAdmin } = require('../middleware/auth');
const { query, queryOne, execute } = require('../db/connection');
const { getSettings, setSettings, maskToken, getSetting, setSetting } = require('../lib/settings');
const { fetchLeadByLeadgenId, debugToken, fieldDataToMap, normalizeLeadFields, getFbConfig } = require('../lib/facebook');
const { sendCapiEventAsync } = require('../lib/capi');

function safeReturn(req, fallback) {
  const u = req.body.return_url || req.query.return_url || fallback;
  if (typeof u !== 'string' || !u.startsWith('/')) return fallback;
  return u;
}

function webhookBaseUrl(req) {
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return `${proto}://${host}`;
}

// ── SETTINGS PAGE ─────────────────────────────────────────────────────────────
router.get('/', requireAdmin, async (req, res) => {
  const cfg = await getFbConfig();
  res.render('facebook/settings', {
    title: 'Facebook Leads Integration',
    cfg,
    masked: {
      appSecret: maskToken(cfg.appSecret),
      pageAccessToken: maskToken(cfg.pageAccessToken)
    },
    webhookUrl: `${webhookBaseUrl(req)}/api/webhook/facebook`,
    page: 'settings'
  });
});

router.post('/', requireAdmin, async (req, res) => {
  const u = req.session.user;
  const { fb_app_id, fb_app_secret, fb_page_access_token, fb_verify_token, fb_enabled } = req.body;
  const updates = {
    fb_app_id: (fb_app_id || '').trim(),
    fb_verify_token: (fb_verify_token || '').trim(),
    fb_enabled: fb_enabled ? '1' : '0'
  };
  // Only overwrite secret/token if non-empty (preserves stored value when admin leaves blank)
  if (fb_app_secret && !fb_app_secret.startsWith('•')) updates.fb_app_secret = fb_app_secret.trim();
  if (fb_page_access_token && !fb_page_access_token.startsWith('•')) updates.fb_page_access_token = fb_page_access_token.trim();
  await setSettings(updates, u.name);
  req.flash('success', 'Facebook settings saved.');
  res.redirect('/admin/facebook');
});

router.post('/test-connection', requireAdmin, async (req, res) => {
  try {
    const cfg = await getFbConfig();
    if (!cfg.pageAccessToken) {
      req.flash('error', 'Page Access Token is not configured.');
      return res.redirect('/admin/facebook');
    }
    if (!cfg.appId || !cfg.appSecret) {
      req.flash('error', 'App ID and App Secret are required to verify the token.');
      return res.redirect('/admin/facebook');
    }
    const info = await debugToken(cfg.pageAccessToken, cfg.appId, cfg.appSecret);
    const data = info && info.data ? info.data : {};
    const valid = data.is_valid;
    const exp = data.expires_at ? new Date(data.expires_at * 1000).toISOString().slice(0, 19).replace('T', ' ') + ' UTC' : 'Never (long-lived)';
    if (valid) {
      req.flash('success', `Token valid. App: ${data.app_id || '?'}, Type: ${data.type || '?'}, Expires: ${exp}`);
    } else {
      req.flash('error', `Token invalid: ${(data.error && data.error.message) || 'unknown'}`);
    }
  } catch (e) {
    req.flash('error', 'Test failed: ' + e.message);
  }
  res.redirect('/admin/facebook');
});

// ── MAPPINGS PAGE ─────────────────────────────────────────────────────────────
router.get('/mappings', requireAdmin, async (req, res) => {
  const mappings = await query(`
    SELECT m.*, p.name as project_name, u.name as assigned_name
    FROM facebook_form_mappings m
    LEFT JOIN projects p ON p.id = m.project_id
    LEFT JOIN users u ON u.id = m.default_assigned_to
    ORDER BY m.created_at DESC`);
  const projects = await query("SELECT id, name FROM projects WHERE status='active' ORDER BY name");
  const staff = await query("SELECT id, name, role FROM users WHERE status='active' AND role IN ('staff','manager') ORDER BY role DESC, name");
  const sources = await query("SELECT name FROM lead_sources WHERE status='active' ORDER BY name");
  const statuses = await query("SELECT name FROM lead_statuses WHERE status='active' ORDER BY name");
  res.render('facebook/mappings', {
    title: 'Facebook Form Mappings',
    mappings, projects, staff, sources, statuses,
    page: 'mappings'
  });
});

router.post('/mappings', requireAdmin, async (req, res) => {
  const { id, page_id, page_name, form_id, form_name, project_id, source, default_status,
    default_assigned_to, default_manager_id, campaign_tag, duplicate_action,
    round_robin_staff_ids, field_map } = req.body;

  if (!page_id || !form_id || !project_id) {
    req.flash('error', 'Page ID, Form ID, and Project are required.');
    return res.redirect('/admin/facebook/mappings');
  }

  // Validate JSON columns
  let fmJson = null;
  if (field_map && field_map.trim()) {
    try { JSON.parse(field_map); fmJson = field_map.trim(); }
    catch (_) { req.flash('error', 'Field Map must be valid JSON.'); return res.redirect('/admin/facebook/mappings'); }
  }
  let rrJson = null;
  if (round_robin_staff_ids && round_robin_staff_ids.trim()) {
    try {
      const arr = JSON.parse(round_robin_staff_ids);
      if (!Array.isArray(arr)) throw new Error('Not an array');
      rrJson = JSON.stringify(arr.map(x => parseInt(x)).filter(Boolean));
    } catch (_) {
      req.flash('error', 'Round-robin staff IDs must be a JSON array of numbers, e.g. [3,5,7].');
      return res.redirect('/admin/facebook/mappings');
    }
  }

  try {
    if (id) {
      await execute(
        `UPDATE facebook_form_mappings SET page_id=?, page_name=?, form_id=?, form_name=?, project_id=?, source=?,
          default_status=?, default_assigned_to=?, default_manager_id=?, campaign_tag=?,
          duplicate_action=?, round_robin_staff_ids=?, field_map=?
         WHERE id=?`,
        [page_id.trim(), page_name || null, form_id.trim(), form_name || null, project_id,
          source || 'Facebook Lead Ads', default_status || 'New Lead',
          default_assigned_to || null, default_manager_id || null,
          campaign_tag || null, duplicate_action || 'skip', rrJson, fmJson, id]
      );
      req.flash('success', 'Mapping updated.');
    } else {
      await execute(
        `INSERT INTO facebook_form_mappings (page_id, page_name, form_id, form_name, project_id, source,
          default_status, default_assigned_to, default_manager_id, campaign_tag,
          duplicate_action, round_robin_staff_ids, field_map)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [page_id.trim(), page_name || null, form_id.trim(), form_name || null, project_id,
          source || 'Facebook Lead Ads', default_status || 'New Lead',
          default_assigned_to || null, default_manager_id || null,
          campaign_tag || null, duplicate_action || 'skip', rrJson, fmJson]
      );
      req.flash('success', 'Mapping added.');
    }
  } catch (e) {
    if (String(e.message).includes('uq_page_form')) {
      req.flash('error', 'This Page+Form combination already has a mapping.');
    } else {
      req.flash('error', 'Failed to save mapping: ' + e.message);
    }
  }
  res.redirect('/admin/facebook/mappings');
});

router.post('/mappings/:id/delete', requireAdmin, async (req, res) => {
  await execute('DELETE FROM facebook_form_mappings WHERE id = ?', [req.params.id]);
  req.flash('success', 'Mapping removed.');
  res.redirect('/admin/facebook/mappings');
});

// ── LOGS PAGE ─────────────────────────────────────────────────────────────────
router.get('/logs', requireAdmin, async (req, res) => {
  const logs = await query(`
    SELECT l.*, lead.full_name as lead_name
    FROM facebook_integration_logs l
    LEFT JOIN leads lead ON lead.id = l.lead_id
    ORDER BY l.created_at DESC LIMIT 200`);
  res.render('facebook/logs', { title: 'Facebook Integration Logs', logs, page: 'logs' });
});

router.get('/logs/:id', requireAdmin, async (req, res) => {
  const log = await queryOne('SELECT * FROM facebook_integration_logs WHERE id = ?', [req.params.id]);
  if (!log) return res.status(404).json({ error: 'Not found' });
  res.json(log);
});

router.post('/logs/:id/retry', requireAdmin, async (req, res) => {
  const log = await queryOne('SELECT * FROM facebook_integration_logs WHERE id = ?', [req.params.id]);
  if (!log || !log.leadgen_id) {
    req.flash('error', 'Cannot retry: log or leadgen_id not found.');
    return res.redirect('/admin/facebook/logs');
  }
  try {
    const { processFbLeadgen } = require('./webhooks');
    const result = await processFbLeadgen({ leadgen_id: log.leadgen_id, page_id: log.page_id, form_id: log.form_id });
    await execute('UPDATE facebook_integration_logs SET retried_at = CURRENT_TIMESTAMP WHERE id = ?', [log.id]);
    req.flash('success', `Retry: ${result.action || 'done'}. ${result.message || ''}`);
  } catch (e) {
    req.flash('error', 'Retry failed: ' + e.message);
  }
  res.redirect('/admin/facebook/logs');
});

// ── MANUAL TEST TOOL ──────────────────────────────────────────────────────────
router.get('/test', requireAdmin, async (req, res) => {
  res.render('facebook/test', { title: 'Facebook Manual Test', result: null, page: 'test' });
});

router.post('/test', requireAdmin, async (req, res) => {
  const { leadgen_id } = req.body;
  let result = null;
  if (!leadgen_id || !leadgen_id.trim()) {
    result = { ok: false, error: 'Enter a leadgen_id.' };
  } else {
    try {
      const { processFbLeadgen } = require('./webhooks');
      const r = await processFbLeadgen({ leadgen_id: leadgen_id.trim(), page_id: null, form_id: null, isTest: true });
      result = { ok: true, ...r };
    } catch (e) {
      result = { ok: false, error: e.message };
    }
  }
  res.render('facebook/test', { title: 'Facebook Manual Test', result, page: 'test' });
});

module.exports = router;
