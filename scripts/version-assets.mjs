import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export function versionAssets(root = resolve(dirname(fileURLToPath(import.meta.url)), '..')){
  const read = path => readFileSync(resolve(root,path));
  const hash = bytes => createHash('sha256').update(bytes).digest('hex').slice(0,12);
  const assets = [];
  let html = read('index.html').toString();
  html = html.replace(/(<(?:script|link)\b[^>]*?\b(?:src|href)=["'])([^"']+)(["'])/g,(all,prefix,url,quote) => {
    if(/^(?:https?:|\/\/|data:)/.test(url)) return all;
    const path=url.split('?')[0].replace(/^\.\//,'');
    if(!/\.(?:js|css)$/.test(path) || path==='js/config.js') return all;
    const versioned=path+'?v='+hash(read(path));
    assets.push('./'+versioned);
    return prefix+versioned+quote;
  });
  writeFileSync(resolve(root,'index.html'),html);
  let worker=read('sw.js').toString();
  const shellBlock=worker.match(/const SHELL = (\[[\s\S]*?\]);/);
  if(!shellBlock) throw new Error('Service worker shell list is missing.');
  // Paths are controlled by this repository, not external input.
  const existing=JSON.parse(shellBlock[1].replace(/'/g,'"'));
  const staticAssets=existing.filter(path=>!path.endsWith('.js') && !path.endsWith('.css') && !path.includes('?v='));
  const shell=[...new Set([...staticAssets,'./js/config.js',...assets])];
  worker=worker.replace(shellBlock[0],'const SHELL = '+JSON.stringify(shell,null,2)+';');
  const digest=createHash('sha256').update(html);
  digest.update(worker.replace(/const VERSION = '[^']*';/, 'const VERSION = "";'));
  for(const url of shell){
    const path=url.split('?')[0].replace(/^\.\//,'');
    if(!path || path==='index.html' || path==='js/config.js') continue;
    digest.update(read(path));
  }
  const version='operate-'+digest.digest('hex').slice(0,12);
  worker=worker.replace(/const VERSION = '[^']*';/,`const VERSION = '${version}';`);
  writeFileSync(resolve(root,'sw.js'),worker);
  return {version,assets:assets.length};
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  console.log('Versioned app assets:',versionAssets());
}
