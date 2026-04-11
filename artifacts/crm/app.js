// ============================================================
// LeadsLMS — Hostinger Entry Point
// This file is the STARTUP FILE you set in Hostinger hPanel.
// It auto-installs dependencies if needed, then starts the app.
// No terminal commands required.
// ============================================================

'use strict';

const path = require('path');
const fs   = require('fs');

const APP_DIR = __dirname;
const NM_PATH = path.join(APP_DIR, 'node_modules');

// ── Step 1: Auto-install dependencies if node_modules is missing ─────────────
if (!fs.existsSync(NM_PATH) || !fs.existsSync(path.join(NM_PATH, 'express'))) {
  console.log('');
  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log('║       FIRST RUN: Installing dependencies...             ║');
  console.log('║       This happens only once. Please wait...            ║');
  console.log('╚══════════════════════════════════════════════════════════╝');

  try {
    // Use execSync so we wait for install to complete before starting the app
    const { execSync } = require('child_process');
    execSync('npm install --production --no-audit --no-fund', {
      cwd: APP_DIR,
      stdio: 'inherit',
      timeout: 120000, // 2 minutes max
    });
    console.log('[SETUP] Dependencies installed successfully.');
  } catch (err) {
    console.error('');
    console.error('╔══════════════════════════════════════════════════════════╗');
    console.error('║         SETUP FAILED — Could not install dependencies   ║');
    console.error('╚══════════════════════════════════════════════════════════╝');
    console.error('  Error:', err.message);
    console.error('');
    console.error('  This means npm is not available in the Hostinger environment.');
    console.error('  Please contact Hostinger support or try re-deploying the app.');
    console.error('');
    process.exit(1);
  }
}

// ── Step 2: Start the actual CRM application ─────────────────────────────────
require('./src/index.js');
