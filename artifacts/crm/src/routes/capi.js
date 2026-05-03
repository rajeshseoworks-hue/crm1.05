const express = require('express');
const router = express.Router();
const { requireAdmin } = require('../middleware/auth');
const { query, queryOne } = require('../db/connection');
const { getSettings, setSettings, maskToken } = require('../lib/settings');
const { sendCapiEvent } = require('../lib/capi');

router.get('/', requireAdmin, async (req, res) => {
  const s = await getSettings('capi_');
  const cfg = {
    enabled: s.capi_enabled === '1',
    pixelId: s.capi_pixel_id || '',
    accessToken: s.capi_access_token || '',
    testEventCode: s.capi_test_event_code || '',
    eventSourceUrl: s.capi_event_source_url || ''
  };
  res.render('capi/settings', {
    title: 'Meta Conversions API',
    cfg,
    masked: { accessToken: maskToken(cfg.accessToken) },
    page: 'settings'
  });
});

router.post('/', requireAdmin, async (req, res) => {
  const u = req.session.user;
  const { capi_pixel_id, capi_access_token, capi_test_event_code, capi_enabled, capi_event_source_url } = req.body;
  const updates = {
    capi_pixel_id: (capi_pixel_id || '').trim(),
    capi_test_event_code: (capi_test_event_code || '').trim(),
    capi_event_source_url: (capi_event_source_url || '').trim(),
    capi_enabled: capi_enabled ? '1' : '0'
  };
  if (capi_access_token && !capi_access_token.startsWith('•')) updates.capi_access_token = capi_access_token.trim();
  await setSettings(updates, u.name);
  req.flash('success', 'CAPI settings saved.');
  res.redirect('/admin/capi');
});

router.post('/test', requireAdmin, async (req, res) => {
  try {
    const result = await sendCapiEvent({
      eventName: 'Lead',
      lead: { id: null, full_name: 'Test User', mobile: '+919999999999', email: 'test@example.com', city: 'Mumbai' },
      source: 'manual', isTest: true,
      customData: { content_name: 'CAPI Connectivity Test' }
    });
    if (result.skipped) req.flash('error', 'CAPI is disabled. Enable it first.');
    else if (result.ok) req.flash('success', `Test event sent. HTTP ${result.http}. Check Meta Events Manager → Test Events.`);
    else req.flash('error', `Test event failed: ${result.error || (result.body || '').slice(0, 200)}`);
  } catch (e) {
    req.flash('error', 'Test event error: ' + e.message);
  }
  res.redirect('/admin/capi');
});

router.get('/logs', requireAdmin, async (req, res) => {
  const logs = await query(`
    SELECT l.*, lead.full_name as lead_name
    FROM meta_capi_logs l
    LEFT JOIN leads lead ON lead.id = l.lead_id
    ORDER BY l.created_at DESC LIMIT 200`);
  res.render('capi/logs', { title: 'Meta CAPI Logs', logs, page: 'logs' });
});

module.exports = router;
