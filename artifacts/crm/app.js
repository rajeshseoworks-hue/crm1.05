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

// ── Step 1: Auto-install dependencies if any declared dep is missing ─────────
// v1.0.5 — Smarter check: scans every package listed in package.json against
// node_modules. This catches the case where an older deployment exists and a
// new release adds a new dependency (e.g. session-file-store in v1.0.5).
let needInstall = !fs.existsSync(NM_PATH);
let missingDep = null;
if (!needInstall) {
  try {
    const pkg = require('./package.json');
    const declared = Object.keys(pkg.dependencies || {});
    for (const dep of declared) {
      if (!fs.existsSync(path.join(NM_PATH, dep))) {
        needInstall = true;
        missingDep = dep;
        break;
      }
    }
  } catch (_) { needInstall = true; }
}

if (needInstall) {
  console.log('');
  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log('║       Installing / updating dependencies...             ║');
  if (missingDep) {
    console.log('║       Trigger: missing package "' + missingDep.padEnd(20) + '" ║');
  }
  console.log('║       This may take 30-90 seconds. Please wait...       ║');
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
