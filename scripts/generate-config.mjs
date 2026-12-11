#!/usr/bin/env node
import { writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { browserKeyProblem, jsString } from './config-key.mjs';
import { versionAssets } from './version-assets.mjs';

const __dir = dirname(fileURLToPath(import.meta.url));
const root = join(__dir, '..');
const outPath = join(root, 'js', 'config.js');

const url = (process.env.SUPABASE_URL || '').trim();
const key = (process.env.SUPABASE_ANON_KEY || '').trim();
const isNetlify = process.env.NETLIFY === 'true';

if (isNetlify && (!url || !key)) {
  console.error('Netlify build failed: set SUPABASE_URL and SUPABASE_ANON_KEY in Environment variables.');
  process.exit(1);
}
const keyProblem = browserKeyProblem(key);
if (keyProblem) {
  console.error(keyProblem);
  process.exit(1);
}

const requireAuth = true;
const syncEnabled = /^true$/i.test((process.env.SYNC_ENABLED || 'false').trim());
const orgId = (process.env.OPERATE_ORG_ID || '').trim();
const allowedUserId = (process.env.OPERATE_ALLOWED_USER_ID || '').trim();
const allowedEmail = (process.env.OPERATE_ALLOWED_EMAIL || '').trim();
const devMode = /^true$/i.test((process.env.OPERATE_DEV_MODE || 'false').trim());
const orgLine = orgId ? `\n  OPERATE_ORG_ID: '${jsString(orgId)}',` : '';
const userIdLine = allowedUserId ? `\n  OPERATE_ALLOWED_USER_ID: '${jsString(allowedUserId)}',` : '';
const emailLine = allowedEmail ? `\n  OPERATE_ALLOWED_EMAIL: '${jsString(allowedEmail)}',` : '';
const devLine = devMode ? `\n  OPERATE_DEV_MODE: true,` : '';
const hasCredentials = url && key && !url.includes('YOUR-PROJECT') && !key.includes('YOUR-ANON');
const content = hasCredentials
  ? `// Generated at build time\nwindow.OPERATE_CONFIG = {\n  SUPABASE_URL: '${jsString(url.replace(/\/$/, ''))}',\n  SUPABASE_ANON_KEY: '${jsString(key)}',\n  REQUIRE_AUTH: ${requireAuth},\n  SYNC_ENABLED: ${syncEnabled},${orgLine}${userIdLine}${emailLine}${devLine}\n};\n`
  : `window.OPERATE_CONFIG = window.OPERATE_CONFIG || {\n  SUPABASE_URL: 'https://YOUR-PROJECT.supabase.co',\n  SUPABASE_ANON_KEY: 'YOUR-ANON-KEY',\n  REQUIRE_AUTH: false,\n  SYNC_ENABLED: false,\n};\n`;

writeFileSync(outPath, content, 'utf8');
console.log(hasCredentials ? 'Wrote js/config.js (configured)' : 'Wrote js/config.js (placeholders)');

console.log('Versioned deployment assets:', versionAssets(root));
