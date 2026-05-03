const crypto = require('crypto');
const { getSettings } = require('./settings');
const { execute } = require('../db/connection');

const GRAPH = 'https://graph.facebook.com/v19.0';

function sha256Lower(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim().toLowerCase();
  if (!s) return null;
  return crypto.createHash('sha256').update(s).digest('hex');
}

function normalizePhone(p) {
  if (!p) return null;
  const digits = String(p).replace(/\D/g, '');
  return digits || null;
}

async function getCapiConfig() {
  const s = await getSettings('capi_');
  return {
    enabled: s.capi_enabled === '1',
    pixelId: s.capi_pixel_id || '',
    accessToken: s.capi_access_token || '',
    testEventCode: s.capi_test_event_code || '',
    eventSourceUrl: s.capi_event_source_url || ''
  };
}

async function logCapiEvent(rec) {
  try {
    await execute(
      `INSERT INTO meta_capi_logs (event_name, event_id, lead_id, pixel_id, source, status, http_code, response_body, error_message)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [rec.event_name || null, rec.event_id || null, rec.lead_id || null, rec.pixel_id || null,
        rec.source || null, rec.status || 'sent', rec.http_code || null,
        rec.response_body ? String(rec.response_body).slice(0, 5000) : null,
        rec.error_message ? String(rec.error_message).slice(0, 1000) : null]
    );
  } catch (e) {
    console.error('CAPI log insert failed:', e.message);
  }
}

/**
 * Send a Conversions API event to Meta.
 * @param {object} opts
 *   eventName, lead {id, full_name, mobile, email, city}, source ('webhook'|'manual'|'import'|'api'),
 *   isTest (bool, default uses config testEventCode)
 */
async function sendCapiEvent(opts) {
  const cfg = await getCapiConfig();
  if (!cfg.enabled) return { skipped: true, reason: 'CAPI disabled' };
  if (!cfg.pixelId || !cfg.accessToken) {
    await logCapiEvent({
      event_name: opts.eventName, lead_id: opts.lead && opts.lead.id, source: opts.source,
      status: 'failed', error_message: 'Pixel ID or Access Token missing'
    });
    return { ok: false, error: 'Pixel ID or Access Token missing' };
  }

  const lead = opts.lead || {};
  const eventId = opts.eventId || `lead_${lead.id || 'na'}_${opts.eventName}_${Date.now()}`;
  const phone = normalizePhone(lead.mobile);
  const userData = {};
  if (phone) userData.ph = [sha256Lower(phone)];
  if (lead.email) userData.em = [sha256Lower(lead.email)];
  if (lead.full_name) {
    const parts = String(lead.full_name).trim().split(/\s+/);
    userData.fn = [sha256Lower(parts[0])];
    if (parts.length > 1) userData.ln = [sha256Lower(parts.slice(1).join(' '))];
  }
  if (lead.city) userData.ct = [sha256Lower(String(lead.city).replace(/\s+/g, ''))];
  userData.client_user_agent = opts.userAgent || 'LeadsLMS-CAPI/1.0';

  const eventTime = Math.floor(Date.now() / 1000);
  const payload = {
    data: [{
      event_name: opts.eventName,
      event_time: eventTime,
      event_id: eventId,
      action_source: 'system_generated',
      event_source_url: cfg.eventSourceUrl || undefined,
      user_data: userData,
      custom_data: opts.customData || {}
    }]
  };
  if (cfg.testEventCode || opts.isTest) {
    payload.test_event_code = opts.testEventCode || cfg.testEventCode;
  }

  const url = `${GRAPH}/${encodeURIComponent(cfg.pixelId)}/events?access_token=${encodeURIComponent(cfg.accessToken)}`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const text = await res.text();
    await logCapiEvent({
      event_name: opts.eventName, event_id: eventId, lead_id: lead.id, pixel_id: cfg.pixelId,
      source: opts.source, status: res.ok ? (opts.isTest ? 'test' : 'sent') : 'failed',
      http_code: res.status, response_body: text,
      error_message: res.ok ? null : text.slice(0, 500)
    });
    return { ok: res.ok, http: res.status, body: text, eventId };
  } catch (err) {
    await logCapiEvent({
      event_name: opts.eventName, event_id: eventId, lead_id: lead.id, pixel_id: cfg.pixelId,
      source: opts.source, status: 'failed', error_message: err.message
    });
    return { ok: false, error: err.message };
  }
}

// Fire-and-forget wrapper that never throws into the caller
function sendCapiEventAsync(opts) {
  Promise.resolve().then(() => sendCapiEvent(opts)).catch(e => console.error('CAPI async error:', e.message));
}

module.exports = { sendCapiEvent, sendCapiEventAsync, getCapiConfig, sha256Lower, normalizePhone };
