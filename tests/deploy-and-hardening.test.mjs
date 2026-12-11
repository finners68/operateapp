import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const read = path => readFileSync(join(root, path), 'utf8');

test('the deployed site contains only browser files', async () => {
  const work = mkdtempSync(join(tmpdir(), 'operate-dist-'));
  try{
    for(const item of ['index.html', 'manifest.json', 'sw.js', 'styles.css', 'js', 'fonts', 'icons', 'assets', 'src', 'supabase', 'docs']){
      cpSync(join(root, item), join(work, item), { recursive: true });
    }
    if(!existsSync(join(work, 'js', 'config.js'))) writeFileSync(join(work, 'js', 'config.js'), 'window.OPERATE_CONFIG={};');
    const { buildDist } = await import('../scripts/build-dist.mjs');
    await buildDist(work, { minifyScripts: false });
    const dist = join(work, 'dist');
    for(const privatePath of ['src', 'supabase', 'docs', 'package.json', 'tests', 'scripts']){
      assert.equal(existsSync(join(dist, privatePath)), false, privatePath + ' must not be published');
    }
    assert.deepEqual(readdirSync(join(dist, 'js')).filter(name => name.endsWith('.map')), []);
    assert.equal(existsSync(join(dist, 'js', 'config.example.js')), false);
    assert.ok(existsSync(join(dist, 'js', 'vendor', 'supabase.js')));
  }finally{
    rmSync(work, { recursive: true, force: true });
  }
});

test('Netlify publishes dist and the page loads no third-party scripts', () => {
  assert.match(read('netlify.toml'), /publish = "dist"/);
  assert.doesNotMatch(read('netlify.toml'), /cdn\.jsdelivr\.net/);
  assert.doesNotMatch(read('index.html'), /<script[^>]+src="https?:/);
  assert.match(read('sw.js'), /js\/vendor\/supabase\.js/);
});

test('flight status uses the shared checks and never sends its key over plain HTTP', () => {
  const source = read('supabase/functions/flight-status/index.ts');
  assert.match(source, /authenticatedClient\(req\)/);
  assert.match(source, /consumeRate\(client, 'flight_status'/);
  assert.doesNotMatch(source, /http:\/\//);
  const migration = read('supabase/migrations/20261211230000_flight_rate_limit_and_hardening.sql');
  assert.match(migration, /WHEN 'flight_status' THEN \d+/);
});

test('signing out removes the workspace copy and stored files from this device', () => {
  const source = read('src/engine/auth.ts');
  const clear = source.slice(source.indexOf('async function clearLocalAccountData'), source.indexOf('function hasUnsavedWorkspaceChanges'));
  for(const key of ['DB_KEY', 'DB_BACKUP_KEY', 'operate_errlog']) assert.ok(clear.includes(key), key);
  assert.match(clear, /idbClearAll\(\)/);
  const signOut = source.slice(source.indexOf('async function signOut'));
  assert.ok(signOut.indexOf('ensureWorkspaceSaved') < signOut.indexOf('auth.signOut'), 'unsaved edits are saved before signing out');
  assert.match(signOut, /await clearLocalAccountData\(\)/);
});
