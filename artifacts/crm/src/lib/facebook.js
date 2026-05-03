const crypto = require('crypto');
const { getSettings } = require('./settings');

const GRAPH = 'https://graph.facebook.com/v19.0';

async function fbGet(url) {
  const res = await fetch(url);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (_) {}
  if (!res.ok) {
    const err = (json && json.error && json.error.message) || text || ('HTTP ' + res.status);
    throw new Error(err);
  }
  return json;
}

async function getFbConfig() {
  const s = await getSettings('fb_');
  return {
    appId: s.fb_app_id || '',
    appSecret: s.fb_app_secret || '',
    pageAccessToken: s.fb_page_access_token || '',
    verifyToken: s.fb_verify_token || '',
    enabled: s.fb_enabled === '1'
  };
}

// Verify webhook signature using app secret (X-Hub-Signature-256)
function verifyWebhookSignature(rawBody, signatureHeader, appSecret) {
  if (!signatureHeader || !appSecret) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(signatureHeader), Buffer.from(expected));
  } catch (_) {
    return false;
  }
}

// Fetch full lead details from the Graph API using the leadgen_id.
async function fetchLeadByLeadgenId(leadgenId, pageAccessToken) {
  if (!leadgenId) throw new Error('leadgen_id is required');
  if (!pageAccessToken) throw new Error('Page Access Token is not configured');
  const url = `${GRAPH}/${encodeURIComponent(leadgenId)}?fields=id,created_time,ad_id,form_id,field_data,campaign_id,campaign_name,adset_id,adset_name&access_token=${encodeURIComponent(pageAccessToken)}`;
  return await fbGet(url);
}

// Validate / inspect a Page Access Token via debug_token endpoint
async function debugToken(token, appId, appSecret) {
  if (!token) throw new Error('Token is required');
  if (!appId || !appSecret) throw new Error('App ID and App Secret required to debug a token');
  const appAccess = `${appId}|${appSecret}`;
  const url = `${GRAPH}/debug_token?input_token=${encodeURIComponent(token)}&access_token=${encodeURIComponent(appAccess)}`;
  return await fbGet(url);
}

// Translate Facebook field_data array into a flat map.
// e.g. [{name: 'full_name', values: ['John Doe']}, ...]
function fieldDataToMap(fieldData) {
  const out = {};
  if (!Array.isArray(fieldData)) return out;
  fieldData.forEach(f => {
    if (!f || !f.name) return;
    const v = Array.isArray(f.values) ? f.values.join(', ') : (f.values || '');
    out[f.name.toLowerCase()] = v;
  });
  return out;
}

// Apply field mapping (custom user-supplied JSON) on top of FB defaults.
// Returns: { full_name, mobile, email, city, extras: {...unknown fields} }
function normalizeLeadFields(fieldMap, customMap) {
  const m = { ...fieldMap };
  const custom = customMap || {};
  const pick = (...keys) => {
    for (const k of keys) {
      const ck = (custom[k] || '').toLowerCase();
      if (ck && m[ck] !== undefined) return m[ck];
      if (m[k] !== undefined) return m[k];
    }
    return null;
  };
  const fullName = pick('full_name', 'name', 'full name', 'first_name') ||
                   ([m.first_name, m.last_name].filter(Boolean).join(' ').trim() || null);
  const mobile = pick('phone_number', 'phone', 'mobile', 'mobile_number');
  const email = pick('email', 'email_address');
  const city = pick('city', 'city_name', 'location');

  const known = new Set([
    'full_name','name','first_name','last_name','phone_number','phone','mobile','mobile_number','email','email_address','city','city_name','location'
  ]);
  Object.values(custom || {}).forEach(v => v && known.add(String(v).toLowerCase()));
  const extras = {};
  Object.entries(m).forEach(([k, v]) => { if (!known.has(k)) extras[k] = v; });

  return { fullName, mobile, email, city, extras };
}

module.exports = {
  GRAPH,
  getFbConfig,
  verifyWebhookSignature,
  fetchLeadByLeadgenId,
  debugToken,
  fieldDataToMap,
  normalizeLeadFields
};
