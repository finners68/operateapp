import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,mkdtempSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import ts from 'typescript';
import {versionAssets} from '../scripts/version-assets.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
function context(extra={}){return vm.createContext({console,Set,Map,WeakMap,Date,Promise,setTimeout,clearTimeout,queueMicrotask,...extra});}
function functions(ctx,file,names){
  const ast=ts.createSourceFile(file,read(file),ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
  const found=ast.statements.filter(node=>ts.isFunctionDeclaration(node)&&names.includes(node.name?.text));
  assert.equal(found.length,names.length);
  vm.runInContext(found.map(node=>node.getText(ast)).join('\n'),ctx);
}
function repository(){
  const ctx=context({});
  vm.runInContext(read('js/db-v2-repo.js'),ctx);
  ctx.validSnapshot=()=>vm.runInContext("Object.fromEntries(WORKSPACE_TABLES.map(table=>[table,WORKSPACE_OBJECT_TABLES.has(table)?null:[]]))",ctx);
  return ctx;
}
test('a workspace read uses one HTTP operation and concurrent readers share it',async()=>{
  const ctx=repository();let calls=0,finish;
  const sb={rpc:()=>{calls++;return new Promise(resolve=>{finish=resolve})}};
  const first=ctx.v2RepoFetchOrg(sb,'org'),second=ctx.v2RepoFetchOrg(sb,'org');
  assert.equal(calls,1);
  finish({data:ctx.validSnapshot(),error:null});
  await Promise.all([first,second]);
  const third=ctx.v2RepoFetchOrg(sb,'org');
  assert.equal(calls,2,'completed reads must not cache stale workspace data');
  finish({data:ctx.validSnapshot(),error:null});await third;
});
test('an incomplete workspace response fails instead of wiping local collections',async()=>{
  const ctx=repository();
  await assert.rejects(ctx.v2RepoFetchOrg({rpc:async()=>({data:{shows:[]},error:null})},'org'),/incomplete workspace/);
});
test('permission errors never fall back to a broader workspace read',async()=>{
  const ctx=repository();let legacy=false;
  const sb={rpc:async()=>({error:{code:'42501',message:'permission denied'}}),from(){legacy=true}};
  await assert.rejects(ctx.v2RepoFetchOrg(sb,'org'),/permission denied/);
  assert.equal(legacy,false);
});
test('multiple workspaces load with bounded concurrency and retain display order',async()=>{
  let active=0,maxActive=0;
  const ctx=context({currentOrgId:'a',v2RepoFetchOrg:async(_sb,id)=>{active++;maxActive=Math.max(maxActive,active);await new Promise(resolve=>setTimeout(resolve,id==='a'?8:1));active--;return{id}},
    composeViewFromV2:async row=>({settings:{id:row.id},events:[{id:row.id,date:'2026-12-11'}],trips:[],ideas:[],notes:[],noteFolders:[],contacts:[],invoices:[],itineraries:[],artists:[]})});
  functions(ctx,'js/db-v2-load.js',['fetchMergedPayload','tagWithOrganisation','sortMergedEvents']);
  const result=await ctx.fetchMergedPayload({},['a','b','c','d'],{});
  assert.equal(maxActive,2);
  assert.deepEqual(Array.from(result.merged.events,row=>row.id),['a','b','c','d']);
  assert.equal(result.primaryView.settings.id,'a');
});
test('tour grouping scans linked journeys once rather than the full workspace per show',()=>{
  let checks=0;
  const shows=Array.from({length:300},(_,id)=>({id:String(id),date:'2026-12-11',flights:[],city:'London'}));
  const journeys=shows.map(show=>({id:'j'+show.id,kind:'travel',icon:'plane',showId:show.id,date:show.date,from:'LHR',to:'JFK'}));
  const ctx=context({store:{events:shows.concat(journeys)},homeAirport:()=>'LHR',sel:{events:()=>shows},
    isPlaneLeg:row=>{checks++;return row.kind==='travel'&&row.icon==='plane'},flightHasDetails:()=>true,
    flightEndpointCodes:row=>({from:row.from,to:row.to}),flightLegWhen:(_row,date)=>({date,start:'12:00'}),tourMarkerKey:(date,start)=>date+start,parseDT:value=>new Date(value)});
  functions(ctx,'js/state.js',['runs','showFlightLegs','ymdGap','decorateRuns']);
  assert.equal(ctx.runs().length,shows.length);
  assert.ok(checks<=shows.length+journeys.length*2,`Too many row checks: ${checks}`);
});
function bridge(extra={}){
  const ctx=context({window:{store:{_seq:1,events:[]}},navigateTo(){},goTab(){},goBack(){},pathForOverlay(){},pathForTab(){},isAppMounted(){},locationToLegacy(){},asShowRecord:row=>row,...extra,exports:{}});
  const source=read('src/api/operate.ts').replace(/^import[\s\S]*?from ['"][^'"]+['"];?\n/gm,'');
  vm.runInContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,ctx);
  return ctx;
}
test('repeated show snapshot reads reuse derived data until the store changes',async()=>{
  const ctx=bridge();let derived=0;
  ctx.window.currentRun=()=>{derived++;return{key:'tour'}};
  const first=ctx.exports.getShowDetailSnapshot('show');
  for(let i=0;i<100;i++)assert.equal(ctx.exports.getShowDetailSnapshot('show'),first);
  assert.equal(derived,1);
  ctx.exports.notifyStore();await Promise.resolve();
  assert.notEqual(ctx.exports.getShowDetailSnapshot('show'),first);
  assert.equal(derived,2);
  ctx.window.store={_seq:2,events:[]};
  assert.notEqual(ctx.exports.getShowDetailSnapshot('show'),first);
});
test('multiple changes in one event notify React once while preserving the latest revision',async()=>{
  const ctx=bridge();let renders=0;
  ctx.exports.subscribeStore(()=>{renders++});
  ctx.exports.notifyStore();ctx.exports.notifyStore();ctx.exports.notifyStore();
  assert.equal(ctx.window.store._seq,4);
  await Promise.resolve();assert.equal(renders,1);
});
test('asset versions are stable and a changed script gets a new cache URL',()=>{
  const root=mkdtempSync(join(tmpdir(),'operate-assets-'));
  try{
    mkdirSync(join(root,'js'));
    writeFileSync(join(root,'index.html'),'<link rel="stylesheet" href="styles.css?v=1"><script defer src="js/app.js?v=1"></script><script defer src="js/config.js"></script>');
    writeFileSync(join(root,'styles.css'),'body{}');writeFileSync(join(root,'js/app.js'),'one');
    writeFileSync(join(root,'sw.js'),"const VERSION = 'old';\nconst SHELL = ['./','./index.html','./js/config.js','./js/app.js','./styles.css'];");
    const first=versionAssets(root),html=readFileSync(join(root,'index.html'),'utf8');
    assert.equal(versionAssets(root).version,first.version);
    assert.match(html,/app\.js\?v=[a-f0-9]{12}/);
    assert.match(html,/src="js\/config\.js"/);
    writeFileSync(join(root,'js/app.js'),'two');
    assert.notEqual(versionAssets(root).version,first.version);
    const worker=readFileSync(join(root,'sw.js'),'utf8');
    assert.ok(worker.includes(readFileSync(join(root,'index.html'),'utf8').match(/js\/app\.js\?v=[a-f0-9]+/)[0]));
  }finally{rmSync(root,{recursive:true,force:true});}
});
function worker({cached={},fetchImpl=async()=>new Response('network'),quickTimers=false}={}){
  const handlers={},values=new Map(Object.entries(cached)),background=[];
  const key=request=>new URL(typeof request==='string'?request:request.url,'https://operate.test/').href;
  const cache={match:async request=>values.get(key(request))?.clone(),put:async(request,response)=>{values.set(key(request),response.clone())}};
  const ctx=context({self:{location:{origin:'https://operate.test'},addEventListener:(name,fn)=>{handlers[name]=fn}},URL,Response,fetch:fetchImpl,caches:{open:async()=>cache},
    ...(quickTimers?{setTimeout:fn=>{queueMicrotask(fn);return 0},clearTimeout(){}}:{})});
  vm.runInContext(read('sw.js'),ctx);
  return {values,async fetch(path,mode='cors'){
    let response;handlers.fetch({request:{url:'https://operate.test/'+path,method:'GET',mode},respondWith:promise=>{response=promise},waitUntil:promise=>background.push(promise)});
    return response;
  },background};
}
test('a cached content-hashed script loads without a network round trip',async()=>{
  let requests=0;
  const url='https://operate.test/js/app.js?v=aaaaaaaaaaaa';
  const sw=worker({cached:{[url]:new Response('cached')},fetchImpl:async()=>{requests++;return new Response('new')}});
  assert.equal(await(await sw.fetch('js/app.js?v=aaaaaaaaaaaa')).text(),'cached');assert.equal(requests,0);
  assert.equal(await(await sw.fetch('js/app.js?v=bbbbbbbbbbbb')).text(),'new');assert.equal(requests,1);
});
test('runtime config still refreshes from the network when a cached copy exists',async()=>{
  const sw=worker({cached:{'https://operate.test/js/config.js':new Response('old')},fetchImpl:async()=>new Response('new')});
  assert.equal(await(await sw.fetch('js/config.js')).text(),'new');
});
test('slow navigation returns the offline shell promptly and updates it in the background',async()=>{
  let finish;
  const sw=worker({cached:{'https://operate.test/index.html':new Response('cached shell')},fetchImpl:()=>new Promise(resolve=>{finish=resolve}),quickTimers:true});
  assert.equal(await(await sw.fetch('','navigate')).text(),'cached shell');
  finish(new Response('new shell'));await Promise.all(sw.background);
  assert.equal(await sw.values.get('https://operate.test/index.html').text(),'new shell');
});

test('cached boarding passes remain available offline without a signed URL request',async()=>{
  let signed=0;
  const ctx=context({idbGet:async()=>'data:image/png;base64,offline-copy',signedUrlForPath:async()=>{signed++;throw Error('Offline')}});
  functions(ctx,'js/db.js',['resolveAttachment']);
  const pass={id:'pass',_idb:true,_storagePath:'org/pass.png',data:'org/pass.png'};
  await ctx.resolveAttachment(pass);
  assert.equal(pass.data,'data:image/png;base64,offline-copy');assert.equal(signed,0);
});
test('startup rehydrates unpublished uploads while leaving downloaded files on disk',async()=>{
  const reads=[];
  const files=[{id:'pending',_idb:true},{id:'uploaded',_idb:true,_storagePath:'org/file.png'}];
  const ctx=context({eachBlobAtt:(_state,visit)=>files.forEach(visit),idbGet:async id=>{reads.push(id);return'data:image/png;base64,cached'}});
  functions(ctx,'js/db.js',['rehydrateBlobs']);
  await ctx.rehydrateBlobs({});
  assert.deepEqual(reads,['pending']);assert.equal(files[1].data,undefined);
});
