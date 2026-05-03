const { query, queryOne, execute } = require('../db/connection');

async function getSetting(key, fallback = null) {
  try {
    const row = await queryOne('SELECT setting_value FROM app_settings WHERE setting_key = ?', [key]);
    return row ? row.setting_value : fallback;
  } catch (e) {
    return fallback;
  }
}

async function getSettings(prefix) {
  try {
    const rows = await query(
      'SELECT setting_key, setting_value FROM app_settings WHERE setting_key LIKE ?',
      [prefix + '%']
    );
    const out = {};
    rows.forEach(r => { out[r.setting_key] = r.setting_value; });
    return out;
  } catch (e) {
    return {};
  }
}

async function setSetting(key, value, updatedBy) {
  const v = value === null || value === undefined ? null : String(value);
  await execute(
    `INSERT INTO app_settings (setting_key, setting_value, updated_by) VALUES (?,?,?)
     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)`,
    [key, v, updatedBy || null]
  );
}

async function setSettings(map, updatedBy) {
  for (const [k, v] of Object.entries(map || {})) {
    await setSetting(k, v, updatedBy);
  }
}

function maskToken(tok, keep = 6) {
  if (!tok) return '';
  const s = String(tok);
  if (s.length <= keep + 4) return '••••' + s.slice(-3);
  return s.slice(0, keep) + '…' + '•'.repeat(8) + s.slice(-4);
}

module.exports = { getSetting, getSettings, setSetting, setSettings, maskToken };
