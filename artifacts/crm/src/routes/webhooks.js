const express = require('express');
const router = express.Router();
const { query, queryOne, execute } = require('../db/connection');
const { getFbConfig, fetchLeadByLeadgenId, fieldDataToMap, normalizeLeadFields, verifyWebhookSignature } = require('../lib/facebook');
const { sendCapiEventAsync } = require('../lib/capi');

async function logIntegration(integrationId, eventType, status, payload, errorMsg) {
  try {
    await execute(
      'INSERT INTO integration_logs (integration_id, event_type, status, payload, error_message) VALUES (?,?,?,?,?)',
      [integrationId, eventType, status, typeof payload === 'string' ? payload : JSON.stringify(payload), errorMsg || null]
    );
  } catch (e) { console.error('Integration log error:', e.message); }
}

async function logFacebook(rec) {
  try {
    await execute(
      `INSERT INTO facebook_integration_logs (page_id, form_id, leadgen_id, lead_id, status, error_message, raw_payload, fetched_payload)
       VALUES (?,?,?,?,?,?,?,?)`,
      [rec.page_id || null, rec.form_id || null, rec.leadgen_id || null, rec.lead_id || null,
        rec.status || 'success', rec.error_message ? String(rec.error_message).slice(0, 500) : null,
        rec.raw_payload ? (typeof rec.raw_payload === 'string' ? rec.raw_payload : JSON.stringify(rec.raw_payload)) : null,
        rec.fetched_payload ? (typeof rec.fetched_payload === 'string' ? rec.fetched_payload : JSON.stringify(rec.fetched_payload)) : null]
    );
  } catch (e) { console.error('FB log error:', e.message); }
}

async function updateSyncStatus(integrationId, error) {
  if (error) {
    await execute("UPDATE integrations SET last_error = ?, last_sync_at = CURRENT_TIMESTAMP, status = 'error' WHERE id = ?", [String(error).slice(0, 500), integrationId]);
  } else {
    await execute("UPDATE integrations SET last_error = NULL, last_sync_at = CURRENT_TIMESTAMP, status = 'connected' WHERE id = ?", [integrationId]);
  }
}

function normalize(data) {
  const name = data.full_name || data.name || data.lead_name || data.customer_name || '';
  const phone = String(data.mobile || data.phone || data.phone_number || data.contact || '').replace(/[^0-9+]/g, '');
  const altPhone = data.alternate_mobile || data.alt_phone || '';
  const message = data.message || data.requirement || data.comments || data.description || '';
  const campaign = data.campaign || data.form_name || data.campaign_name || data.ad_name || '';
  const city = data.city || data.location || '';
  const budget = data.budget || '';
  const externalRef = data.external_ref || data.form_id || data.listing_id || data.campaign_id || campaign || '';
  const email = data.email || '';
  return { name: name.trim(), phone, altPhone, message, campaign, city, budget, externalRef, email };
}

async function findOrCreateLead(integration, normalized) {
  let mapping = null;
  if (normalized.externalRef) {
    mapping = await queryOne('SELECT * FROM integration_mappings WHERE integration_id = ? AND external_ref = ?', [integration.id, normalized.externalRef]);
  }
  if (!mapping) {
    mapping = await queryOne('SELECT * FROM integration_mappings WHERE integration_id = ? AND external_ref = ?', [integration.id, '*']);
  }

  let projectId = mapping ? mapping.project_id : null;
  const defaultStatus = (mapping && mapping.default_status) ? mapping.default_status : 'New Lead';
  const assignedTo = (mapping && mapping.default_assigned_to) ? mapping.default_assigned_to : null;
  if (!projectId) {
    const fallback = await queryOne("SELECT id FROM projects WHERE status = 'active' ORDER BY id LIMIT 1");
    projectId = fallback ? fallback.id : null;
  }
  if (!projectId) return { action: 'skipped', reason: 'No project mapping and no active projects' };
  if (!normalized.phone) return { action: 'skipped', reason: 'No phone number provided' };

  const existing = await queryOne('SELECT id, project_id, full_name, mobile, email, city FROM leads WHERE mobile = ?', [normalized.phone]);
  if (existing) {
    await execute('INSERT INTO lead_activity_logs (lead_id, user_id, action, description) VALUES (?,?,?,?)',
      [existing.id, null, 'Integration Update', `New enquiry received from ${integration.source_name}. ${normalized.campaign ? 'Campaign: ' + normalized.campaign + '. ' : ''}${normalized.message ? 'Message: ' + normalized.message.slice(0, 200) : ''}`]);
    if (normalized.message) {
      await execute('UPDATE leads SET last_remark = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [normalized.message.slice(0, 500), existing.id]);
    }
    return { action: 'updated', leadId: existing.id, lead: existing };
  }

  const insertResult = await execute(
    'INSERT INTO leads (full_name, mobile, alternate_mobile, project_id, source, assigned_to, status, last_remark, city, budget) VALUES (?,?,?,?,?,?,?,?,?,?)',
    [normalized.name || 'Unknown', normalized.phone, normalized.altPhone || null, projectId, integration.source_name, assignedTo, defaultStatus, normalized.message || null, normalized.city || null, normalized.budget || null]
  );
  const leadId = insertResult[0].insertId;
  await execute('INSERT INTO lead_activity_logs (lead_id, user_id, action, description) VALUES (?,?,?,?)',
    [leadId, null, 'Lead Created', `Lead auto-created from ${integration.source_name} integration. ${normalized.campaign ? 'Campaign/Form: ' + normalized.campaign : ''}`]);
  return { action: 'created', leadId, lead: { id: leadId, full_name: normalized.name, mobile: normalized.phone, email: normalized.email, city: normalized.city } };
}

// ── Facebook leadgen processing (used by webhook + manual test + retry) ───────
async function pickRoundRobinAssignee(mapping) {
  if (mapping.default_assigned_to) return mapping.default_assigned_to;
  if (!mapping.round_robin_staff_ids) return null;
  let arr = [];
  try { arr = JSON.parse(mapping.round_robin_staff_ids); } catch (_) { return null; }
  if (!Array.isArray(arr) || !arr.length) return null;
  const next = (mapping.round_robin_counter || 0) % arr.length;
  await execute('UPDATE facebook_form_mappings SET round_robin_counter = round_robin_counter + 1 WHERE id = ?', [mapping.id]);
  return arr[next];
}

async function processFbLeadgen({ leadgen_id, page_id, form_id, isTest }) {
  const cfg = await getFbConfig();
  if (!cfg.pageAccessToken) {
    await logFacebook({ page_id, form_id, leadgen_id, status: 'failed', error_message: 'Page Access Token not configured' });
    return { action: 'failed', message: 'Page Access Token not configured' };
  }

  let fetched;
  try {
    fetched = await fetchLeadByLeadgenId(leadgen_id, cfg.pageAccessToken);
  } catch (e) {
    await logFacebook({ page_id, form_id, leadgen_id, status: 'failed', error_message: e.message, raw_payload: { leadgen_id, page_id, form_id } });
    return { action: 'failed', message: e.message };
  }

  const fbFormId = form_id || fetched.form_id || null;
  let mapping = null;
  if (fbFormId) {
    mapping = await queryOne(
      'SELECT * FROM facebook_form_mappings WHERE form_id = ? AND status = "active" LIMIT 1',
      [String(fbFormId)]
    );
  }

  // Field mapping
  let customMap = null;
  if (mapping && mapping.field_map) {
    try { customMap = JSON.parse(mapping.field_map); } catch (_) {}
  }
  const fieldMap = fieldDataToMap(fetched.field_data);
  const norm = normalizeLeadFields(fieldMap, customMap);

  if (!mapping) {
    await logFacebook({ page_id, form_id: fbFormId, leadgen_id, status: 'failed',
      error_message: 'No mapping found for form_id ' + fbFormId, raw_payload: { leadgen_id, page_id, form_id }, fetched_payload: fetched });
    return { action: 'failed', message: 'No mapping found for this form. Add one under Page & Form Mappings.' };
  }

  if (!norm.mobile && !norm.email) {
    await logFacebook({ page_id, form_id: fbFormId, leadgen_id, status: 'failed',
      error_message: 'No phone or email in lead', raw_payload: { leadgen_id, page_id, form_id }, fetched_payload: fetched });
    return { action: 'failed', message: 'Lead has no phone or email — nothing to import.' };
  }

  // Duplicate detection (project-wise, mobile then email)
  let dup = null;
  if (norm.mobile) {
    dup = await queryOne('SELECT id FROM leads WHERE mobile = ? AND project_id = ? LIMIT 1',
      [String(norm.mobile).replace(/[^0-9+]/g, ''), mapping.project_id]);
  }
  if (!dup && norm.email) {
    dup = await queryOne('SELECT id FROM leads WHERE email = ? AND project_id = ? LIMIT 1', [norm.email, mapping.project_id]).catch(() => null);
  }

  if (dup && mapping.duplicate_action === 'skip') {
    await logFacebook({ page_id, form_id: fbFormId, leadgen_id, lead_id: dup.id, status: 'duplicate_skipped',
      raw_payload: { leadgen_id, page_id, form_id }, fetched_payload: fetched });
    return { action: 'duplicate_skipped', leadId: dup.id, message: 'Duplicate skipped per mapping rule.' };
  }

  const assignedTo = await pickRoundRobinAssignee(mapping);
  const extrasNote = Object.keys(norm.extras || {}).length
    ? '\n[FB extras] ' + Object.entries(norm.extras).map(([k, v]) => `${k}: ${v}`).join(' | ')
    : '';
  const remark = `[${mapping.source || 'Facebook Lead Ads'}${mapping.campaign_tag ? ' / ' + mapping.campaign_tag : ''}] leadgen_id ${leadgen_id}${extrasNote}`;

  let leadId;
  try {
    let insertResult;
    try {
      insertResult = await execute(
        `INSERT INTO leads (full_name, mobile, email, project_id, source, assigned_to, status, last_remark, city)
         VALUES (?,?,?,?,?,?,?,?,?)`,
        [norm.fullName || 'Facebook Lead', String(norm.mobile || '').replace(/[^0-9+]/g, '') || '', norm.email || null,
          mapping.project_id, mapping.source || 'Facebook Lead Ads', assignedTo, mapping.default_status || 'New Lead', remark, norm.city || null]
      );
    } catch (e1) {
      if (String(e1.message).toLowerCase().includes("unknown column 'email'")) {
        insertResult = await execute(
          `INSERT INTO leads (full_name, mobile, project_id, source, assigned_to, status, last_remark, city)
           VALUES (?,?,?,?,?,?,?,?)`,
          [norm.fullName || 'Facebook Lead', String(norm.mobile || '').replace(/[^0-9+]/g, '') || '',
            mapping.project_id, mapping.source || 'Facebook Lead Ads', assignedTo, mapping.default_status || 'New Lead', remark, norm.city || null]
        );
      } else { throw e1; }
    }
    leadId = insertResult[0].insertId;
    await execute('INSERT INTO lead_activity_logs (lead_id, user_id, action, description) VALUES (?,?,?,?)',
      [leadId, null, 'Lead Created', `Auto-created from Facebook Lead Ads form ${mapping.form_name || fbFormId}`]);
  } catch (e) {
    await logFacebook({ page_id, form_id: fbFormId, leadgen_id, status: 'failed', error_message: e.message,
      raw_payload: { leadgen_id, page_id, form_id }, fetched_payload: fetched });
    return { action: 'failed', message: e.message };
  }

  const status = isTest ? 'test' : 'success';
  await logFacebook({ page_id, form_id: fbFormId, leadgen_id, lead_id: leadId, status,
    raw_payload: { leadgen_id, page_id, form_id }, fetched_payload: fetched });

  // Fire CAPI Lead event (does not block)
  sendCapiEventAsync({
    eventName: 'Lead',
    lead: { id: leadId, full_name: norm.fullName, mobile: norm.mobile, email: norm.email, city: norm.city },
    source: 'webhook',
    customData: { lead_event_source: 'crm', form_id: fbFormId, page_id }
  });
  if ((mapping.default_status || '').toLowerCase().includes('interest')) {
    sendCapiEventAsync({
      eventName: 'InterestedLead',
      lead: { id: leadId, full_name: norm.fullName, mobile: norm.mobile, email: norm.email, city: norm.city },
      source: 'webhook'
    });
  }

  return { action: isTest ? 'test_imported' : 'created', leadId, message: 'Lead imported successfully.' };
}

// ── Facebook GET verify ───────────────────────────────────────────────────────
router.get('/facebook', async (req, res) => {
  const cfg = await getFbConfig();
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && cfg.verifyToken && token === cfg.verifyToken) {
    return res.status(200).send(challenge || 'OK');
  }
  return res.status(403).send('Forbidden');
});

// ── Facebook POST webhook (leadgen) ───────────────────────────────────────────
router.post('/facebook', async (req, res) => {
  const cfg = await getFbConfig();
  // Optional signature check (only if app secret configured)
  if (cfg.appSecret && req.headers['x-hub-signature-256']) {
    const raw = JSON.stringify(req.body || {});
    if (!verifyWebhookSignature(raw, req.headers['x-hub-signature-256'], cfg.appSecret)) {
      return res.status(401).send('Invalid signature');
    }
  }
  // Always ACK quickly to Facebook even if processing fails (per Meta best practice)
  res.status(200).send('EVENT_RECEIVED');

  const body = req.body || {};
  const entries = Array.isArray(body.entry) ? body.entry : [];
  for (const entry of entries) {
    const pageId = entry.id;
    const changes = Array.isArray(entry.changes) ? entry.changes : [];
    for (const ch of changes) {
      if (ch.field !== 'leadgen') continue;
      const v = ch.value || {};
      try {
        await processFbLeadgen({
          leadgen_id: v.leadgen_id, page_id: pageId || v.page_id, form_id: v.form_id
        });
      } catch (e) {
        await logFacebook({ page_id: pageId, form_id: v.form_id, leadgen_id: v.leadgen_id, status: 'failed',
          error_message: e.message, raw_payload: body });
      }
    }
  }
});

// ── Generic webhook (existing) ────────────────────────────────────────────────
router.post('/:source', async (req, res) => {
  const sourceKey = req.params.source;
  const apiKey = req.headers['x-api-key'] || req.query.api_key;

  if (!apiKey) return res.status(401).json({ success: false, error: 'Missing API key' });

  const integration = await queryOne(
    "SELECT * FROM integrations WHERE source_key = ? AND api_key = ? AND status IN ('connected','error')",
    [sourceKey, apiKey]
  );
  if (!integration) return res.status(403).json({ success: false, error: 'Invalid API key or integration not active' });

  try {
    const payload = req.body;
    if (sourceKey === 'whatsapp') return await handleWhatsAppResponse(integration, payload, res);

    const leads = Array.isArray(payload.leads) ? payload.leads : (Array.isArray(payload) ? payload : [payload]);
    const results = [];
    for (const leadData of leads) {
      const normalized = normalize(leadData);
      const result = await findOrCreateLead(integration, normalized);
      results.push(result);
      await logIntegration(integration.id, 'lead_received', result.action, leadData, null);
      if (result.action === 'created' && result.lead) {
        sendCapiEventAsync({ eventName: 'Lead', lead: result.lead, source: 'api' });
      }
    }
    await updateSyncStatus(integration.id, null);
    res.json({ success: true, processed: results.length, results });
  } catch (err) {
    console.error(`Webhook error [${sourceKey}]:`, err.message);
    await logIntegration(integration.id, 'webhook_error', 'error', req.body, err.message);
    await updateSyncStatus(integration.id, err.message);
    res.status(500).json({ success: false, error: 'Processing failed' });
  }
});

async function handleWhatsAppResponse(integration, payload, res) {
  const phone = String(payload.phone || payload.from || payload.wa_id || '').replace(/[^0-9+]/g, '');
  const message = payload.message || payload.text || payload.body || '';
  if (!phone) {
    await logIntegration(integration.id, 'wa_response', 'skipped', payload, 'No phone number');
    return res.status(400).json({ success: false, error: 'Phone number required' });
  }
  const existing = await queryOne('SELECT id FROM leads WHERE mobile = ?', [phone]);
  if (existing) {
    await execute('INSERT INTO lead_activity_logs (lead_id, user_id, action, description) VALUES (?,?,?,?)',
      [existing.id, null, 'WhatsApp Response', `Customer replied via WhatsApp. ${message ? 'Message: ' + message.slice(0, 300) : ''}`]);
    if (message) {
      await execute('UPDATE leads SET last_remark = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [`[WA Reply] ${message.slice(0, 500)}`, existing.id]);
    }
    await logIntegration(integration.id, 'wa_response', 'matched', payload, null);
    await updateSyncStatus(integration.id, null);
    return res.json({ success: true, action: 'updated', leadId: existing.id });
  }
  const fallback = await queryOne("SELECT id FROM projects WHERE status = 'active' ORDER BY id LIMIT 1");
  const waProjectId = fallback ? fallback.id : null;
  if (!waProjectId) {
    await logIntegration(integration.id, 'wa_response', 'skipped', payload, 'No active projects');
    return res.status(400).json({ success: false, error: 'No active projects configured' });
  }
  const insertResult = await execute(
    'INSERT INTO leads (full_name, mobile, project_id, source, status, last_remark) VALUES (?,?,?,?,?,?)',
    [payload.name || 'WhatsApp Lead', phone, waProjectId, 'WhatsApp Business API', 'New Lead', message ? `[WA] ${message.slice(0, 500)}` : null]
  );
  const leadId = insertResult[0].insertId;
  await execute('INSERT INTO lead_activity_logs (lead_id, user_id, action, description) VALUES (?,?,?,?)',
    [leadId, null, 'Lead Created', `Lead auto-created from WhatsApp Business API response. ${message ? 'Message: ' + message.slice(0, 300) : ''}`]);
  await logIntegration(integration.id, 'wa_response', 'created', payload, null);
  await updateSyncStatus(integration.id, null);
  sendCapiEventAsync({ eventName: 'Lead', lead: { id: leadId, full_name: payload.name || 'WhatsApp Lead', mobile: phone }, source: 'api' });
  return res.json({ success: true, action: 'created', leadId });
}

module.exports = router;
module.exports.processFbLeadgen = processFbLeadgen;
