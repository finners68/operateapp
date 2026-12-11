#!/usr/bin/env node
/* Assemble the deployable site in dist/.
   Only files the browser needs are copied: source code, migrations, docs, tests,
   source maps and seed data stay out of the public site.
   Run after build:react and generate-config, which version the assets and write js/config.js. */
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { minify } from 'vite';

const ROOT_FILES = ['index.html', 'manifest.json', 'sw.js', 'styles.css'];
const ASSET_DIRS = { fonts: /\.(woff2|txt)$/, icons: /\.png$/, assets: /\.(png|svg|jpe?g|webp)$/ };

export async function buildDist(root = join(dirname(fileURLToPath(import.meta.url)), '..'), { minifyScripts = true } = {}){
  const out = join(root, 'dist');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });

  for(const file of ROOT_FILES) copyFileSync(join(root, file), join(out, file));
  for(const [dir, pattern] of Object.entries(ASSET_DIRS)){
    mkdirSync(join(out, dir), { recursive: true });
    for(const name of readdirSync(join(root, dir))){
      if(pattern.test(name)) copyFileSync(join(root, dir, name), join(out, dir, name));
    }
  }

  if(!existsSync(join(root, 'js', 'config.js'))) throw new Error('js/config.js is missing. Run scripts/generate-config.mjs first.');
  mkdirSync(join(out, 'js'), { recursive: true });
  cpSync(join(root, 'js', 'vendor'), join(out, 'js', 'vendor'), { recursive: true });
  let minified = 0;
  for(const name of readdirSync(join(root, 'js'))){
    if(name === 'config.example.js') continue;
    if(!/\.(js|css)$/.test(name)) continue;
    const source = readFileSync(join(root, 'js', name), 'utf8');
    // The engine files are classic scripts that share globals, so top-level names must survive.
    if(minifyScripts && name.endsWith('.js') && name !== 'config.js' && name !== 'react-show.js'){
      const result = await minify(name, source, { module: false, mangle: { toplevel: false }, compress: true });
      if(result.errors && result.errors.length) throw new Error('Could not minify js/' + name + ': ' + result.errors[0].message);
      writeFileSync(join(out, 'js', name), result.code.replace(/\/\/# sourceMappingURL=.*$/m, ''));
      minified++;
    } else {
      writeFileSync(join(out, 'js', name), source.replace(/\/\/# sourceMappingURL=.*$/m, ''));
    }
  }

  // Every file the service worker precaches must exist, or installation fails offline.
  const worker = readFileSync(join(out, 'sw.js'), 'utf8');
  const shell = JSON.parse(worker.match(/const SHELL = (\[[\s\S]*?\]);/)[1]);
  for(const url of shell){
    const path = url.split('?')[0].replace(/^\.\//, '');
    if(path && !existsSync(join(out, path))) throw new Error('Service worker lists ' + path + ' but dist/ does not contain it.');
  }
  return { out, minified };
}

if(process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href){
  const { minified } = await buildDist();
  console.log('Wrote dist/ (' + minified + ' scripts minified)');
}
