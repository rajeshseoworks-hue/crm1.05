const express = require('express');
const router = express.Router();
const { query, queryOne, execute } = require('../db/connection');

async function logIntegration(integrationId, eventType, status, payload, errorMsg) {
  try {
    await execute(
      'INSERT INTO integration_logs (integration_id, event_type, status, payload, error_message) VALUES (?,?,?,?,?)',
      [integrationId, eventType, status, typeof payload === 'string' ? payload : JSON.stringify(payload), errorMsg || null]
    );
  } catch (e) {
    console.error('Integration log error:', e.message);
  }
}

async function updateSyncStatus(integrationId, error) {
  if (error) {
    await execute("UPDATE integrations SET last_error = ?, last_sync_at = CURRENT_TIMESTAMP, status = 'error' WHERE id = ?", [String(error).slice(0, 500), integrationId]);
  } else {
    await execute("UPDATE integrations SET last_error = NULL, last_sync_at = CURRENT_TIMESTAMP, status = 'connected' WHERE id = ?", [integrationId]);
  }
}

function normalize(data, sourceKey) {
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

async function findOrCreateLead(integration, normalized, sourceKey) {
  let mapping = null;
  if (normalized.externalRef) {
    mapping = await queryOne(
      'SELECT * FROM integration_mappings WHERE integration_id = ? AND external_ref = ?',
      [integration.id, normalized.externalRef]
    );
  }
  if (!mapping) {
    mapping = await queryOne(
      'SELECT * FROM integration_mappings WHERE integration_id = ? AND external_ref = ?',
      [integration.id, '*']
    );
  }

  let projectId = mapping ? mapping.project_id : null;
  const defaultStatus = (mapping && mapping.default_status) ? mapping.default_status : 'New Lead';
  const assignedTo = (mapping && mapping.default_assigned_to) ? mapping.default_assigned_to : null;

  if (!projectId) {
    const fallback = await queryOne("SELECT id FROM projects WHERE status = 'active' ORDER BY id LIMIT 1");
    projectId = fallback ? fallback.id : null;
  }

  if (!projectId) {
    return { action: 'skipped', reason: 'No project mapping and no active projects' };
  }

  if (!normalized.phone) {
    return { action: 'skipped', reason: 'No phone number provided' };
  }

  const existing = await queryOne('SELECT id, project_id FROM leads WHERE mobile = ?', [normalized.phone]);

  if (existing) {
    await execute(
      'INSERT INTO lead_activity_logs (lead_id, user_id, action, description) VALUES (?,?,?,?)',
      [existing.id, null, 'Integration Update', `New enquiry received from ${integration.source_name}. ${normalized.campaign ? 'Campaign: ' + normalized.campaign + '. ' : ''}${normalized.message ? 'Message: ' + normalized.message.slice(0, 200) : ''}`]
    );

    if (normalized.message) {
      await execute('UPDATE leads SET last_remark = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [normalized.message.slice(0, 500), existing.id]);
    }

    return { action: 'updated', leadId: existing.id };
  }

  const insertResult = await execute(
    'INSERT INTO leads (full_name, mobile, alternate_mobile, project_id, source, assigned_to, status, last_remark, city, budget) VALUES (?,?,?,?,?,?,?,?,?,?)',
    [
      normalized.name || 'Unknown',
      normalized.phone,
      normalized.altPhone || null,
      projectId,
      integration.source_name,
      assignedTo,
      defaultStatus,
      normalized.message || null,
      normalized.city || null,
      normalized.budget || null
    ]
  );
  const leadId = insertResult[0].insertId;

  await execute(
    'INSERT INTO lead_activity_logs (lead_id, user_id, action, description) VALUES (?,?,?,?)',
    [leadId, null, 'Lead Created', `Lead auto-created from ${integration.source_name} integration. ${normalized.campaign ? 'Campaign/Form: ' + normalized.campaign : ''}`]
  );

  return { action: 'created', leadId };
}

router.post('/:source', async (req, res) => {
  const sourceKey = req.params.source;
  const apiKey = req.headers['x-api-key'] || req.query.api_key;

  if (!apiKey) {
    return res.status(401).json({ success: false, error: 'Missing API key' });
  }

  const integration = await queryOne(
    "SELECT * FROM integrations WHERE source_key = ? AND api_key = ? AND status IN ('connected','error')",
    [sourceKey, apiKey]
  );

  if (!integration) {
    return res.status(403).json({ success: false, error: 'Invalid API key or integration not active' });
  }

  try {
    const payload = req.body;

    if (sourceKey === 'whatsapp') {
      return await handleWhatsAppResponse(integration, payload, res);
    }

    const leads = Array.isArray(payload.leads) ? payload.leads : (Array.isArray(payload) ? payload : [payload]);
    const results = [];

    for (const leadData of leads) {
      const normalized = normalize(leadData, sourceKey);
      const result = await findOrCreateLead(integration, normalized, sourceKey);
      results.push(result);
      await logIntegration(integration.id, 'lead_received', result.action, leadData, null);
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
  const timestamp = payload.timestamp || new Date().toISOString();

  if (!phone) {
    await logIntegration(integration.id, 'wa_response', 'skipped', payload, 'No phone number');
    return res.status(400).json({ success: false, error: 'Phone number required' });
  }

  const existing = await queryOne('SELECT id FROM leads WHERE mobile = ?', [phone]);

  if (existing) {
    await execute(
      'INSERT INTO lead_activity_logs (lead_id, user_id, action, description) VALUES (?,?,?,?)',
      [existing.id, null, 'WhatsApp Response', `Customer replied via WhatsApp. ${message ? 'Message: ' + message.slice(0, 300) : ''}`]
    );

    if (message) {
      await execute('UPDATE leads SET last_remark = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [`[WA Reply] ${message.slice(0, 500)}`, existing.id]);
    }

    await logIntegration(integration.id, 'wa_response', 'matched', payload, null);
    await updateSyncStatus(integration.id, null);
    return res.json({ success: true, action: 'updated', leadId: existing.id });

  } else {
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

    await execute(
      'INSERT INTO lead_activity_logs (lead_id, user_id, action, description) VALUES (?,?,?,?)',
      [leadId, null, 'Lead Created', `Lead auto-created from WhatsApp Business API response. ${message ? 'Message: ' + message.slice(0, 300) : ''}`]
    );

    await logIntegration(integration.id, 'wa_response', 'created', payload, null);
    await updateSyncStatus(integration.id, null);
    return res.json({ success: true, action: 'created', leadId });
  }
}

module.exports = router;
