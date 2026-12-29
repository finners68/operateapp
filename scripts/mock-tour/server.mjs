#!/usr/bin/env node
/* Mock tour: the real app from this folder, with invented data and no cloud.
   - js/config.js is replaced, so nothing here can read or write Supabase.
   - It runs on its own port, so browser storage is separate from the real app.
   - Only this computer can open it, and it is never copied into dist/.
   Run: npm run mock:tour, then open http://localhost:4310/mock */
import { createServer } from 'node:http';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = realpathSync(join(here, '..', '..'));
const port = Number(process.env.PORT) || 4310;

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};
const PUBLIC = /^\/(?:(?:js|fonts|icons|assets)\/[^?]+|styles\.css|manifest\.json)$/;
const LOCAL_CONFIG = `window.OPERATE_CONFIG = {
  SUPABASE_URL: 'https://YOUR-PROJECT.supabase.co', SUPABASE_ANON_KEY: 'YOUR-ANON-KEY',
  REQUIRE_AUTH: false, SYNC_ENABLED: false
};`;

function appPage(){
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const engine = '<script defer src="js/state.js';
  if(!html.includes(engine)) throw new Error('index.html no longer loads js/state.js where the mock tour expects it.');
  return html
    .replace(engine, '<script defer src="mock/seed.js"></script>\n' + engine)
    .replace('<title>Operate</title>', '<title>Operate (mock tour)</title>');
}

createServer((req, res) => {
  const send = (status, type, body) => {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(body);
  };
  try{
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if(path === '/' || path === '/index.html') return send(200, TYPES['.html'], appPage());
    if(path === '/mock' || path === '/mock/') return send(200, TYPES['.html'], readFileSync(join(here, 'menu.html')));
    if(path === '/mock/seed.js') return send(200, TYPES['.js'], readFileSync(join(here, 'seed.js')));
    if(path === '/js/config.js') return send(200, TYPES['.js'], LOCAL_CONFIG);
    if(PUBLIC.test(path)){
      const file = realpathSync(join(root, path));
      if(file.startsWith(root + sep) && statSync(file).isFile()){
        return send(200, TYPES[extname(file)] || 'application/octet-stream', readFileSync(file));
      }
    }
    send(404, 'text/plain', 'Not found');
  }catch(e){
    if(e.code === 'ENOENT') return send(404, 'text/plain', 'Not found');
    console.error(e);
    send(500, 'text/plain', String(e.message));
  }
}).listen(port, 'localhost', () => console.log(`Mock tour: http://localhost:${port}/mock`));
