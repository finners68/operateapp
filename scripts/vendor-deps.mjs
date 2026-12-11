#!/usr/bin/env node
/* Copy browser libraries from node_modules into js/vendor so the app serves them itself.
   Served from our own origin they work offline (the service worker caches them)
   and the page no longer trusts a third-party CDN to run code. */
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const vendorDir = join(root, 'js', 'vendor');
mkdirSync(vendorDir, { recursive: true });

const supabasePkg = join(root, 'node_modules', '@supabase', 'supabase-js');
const { version } = JSON.parse(readFileSync(join(supabasePkg, 'package.json'), 'utf8'));
copyFileSync(join(supabasePkg, 'dist', 'umd', 'supabase.js'), join(vendorDir, 'supabase.js'));
console.log('Vendored @supabase/supabase-js', version);
