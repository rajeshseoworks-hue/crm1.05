-- v1.0.3 — Import dup control + Facebook Lead Ads + Meta Conversions API
-- All CREATE IF NOT EXISTS — safe to re-run on production.
-- Written using portable forms so it works under both MySQL (production) and
-- PostgreSQL (Replit dev). The Node migration runner strips INDEX clauses for PG.

-- Generic key/value settings used by Facebook + Meta CAPI panels.
CREATE TABLE IF NOT EXISTS app_settings (
  setting_key VARCHAR(100) PRIMARY KEY,
  setting_value TEXT,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_by VARCHAR(100) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Facebook Page/Form -> CRM mapping
CREATE TABLE IF NOT EXISTS facebook_form_mappings (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  page_id VARCHAR(100) NOT NULL,
  page_name VARCHAR(200) DEFAULT NULL,
  form_id VARCHAR(100) NOT NULL,
  form_name VARCHAR(200) DEFAULT NULL,
  project_id INT UNSIGNED NOT NULL,
  source VARCHAR(100) DEFAULT 'Facebook Lead Ads',
  default_status VARCHAR(50) DEFAULT 'New Lead',
  default_assigned_to INT UNSIGNED DEFAULT NULL,
  default_manager_id INT UNSIGNED DEFAULT NULL,
  campaign_tag VARCHAR(200) DEFAULT NULL,
  duplicate_action VARCHAR(20) DEFAULT 'skip',
  round_robin_staff_ids TEXT DEFAULT NULL,
  round_robin_counter INT UNSIGNED DEFAULT 0,
  field_map TEXT DEFAULT NULL,
  status VARCHAR(20) DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (page_id, form_id),
  INDEX idx_form_id (form_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Facebook integration event log
CREATE TABLE IF NOT EXISTS facebook_integration_logs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  page_id VARCHAR(100) DEFAULT NULL,
  form_id VARCHAR(100) DEFAULT NULL,
  leadgen_id VARCHAR(100) DEFAULT NULL,
  lead_id INT UNSIGNED DEFAULT NULL,
  status VARCHAR(30) DEFAULT 'success',
  error_message TEXT DEFAULT NULL,
  raw_payload TEXT DEFAULT NULL,
  fetched_payload TEXT DEFAULT NULL,
  retried_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_fblog_created (created_at),
  INDEX idx_fblog_leadgen (leadgen_id),
  INDEX idx_fblog_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Meta Conversions API event log
CREATE TABLE IF NOT EXISTS meta_capi_logs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_name VARCHAR(100) NOT NULL,
  event_id VARCHAR(100) DEFAULT NULL,
  lead_id INT UNSIGNED DEFAULT NULL,
  pixel_id VARCHAR(100) DEFAULT NULL,
  source VARCHAR(50) DEFAULT NULL,
  status VARCHAR(20) DEFAULT 'sent',
  http_code INT DEFAULT NULL,
  response_body TEXT DEFAULT NULL,
  error_message TEXT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_capilog_created (created_at),
  INDEX idx_capilog_event (event_name),
  INDEX idx_capilog_lead (lead_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Import job log (for audit + summary recall)
CREATE TABLE IF NOT EXISTS import_logs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED DEFAULT NULL,
  filename VARCHAR(255) DEFAULT NULL,
  project_id INT UNSIGNED DEFAULT NULL,
  total_rows INT UNSIGNED DEFAULT 0,
  imported INT UNSIGNED DEFAULT 0,
  duplicates_skipped INT UNSIGNED DEFAULT 0,
  duplicates_updated INT UNSIGNED DEFAULT 0,
  invalid_rows INT UNSIGNED DEFAULT 0,
  failed_rows INT UNSIGNED DEFAULT 0,
  allow_duplicates TINYINT(1) DEFAULT 0,
  update_existing TINYINT(1) DEFAULT 0,
  notes TEXT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_implog_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
