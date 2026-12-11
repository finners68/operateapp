import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import ts from 'typescript';

function context(extra = {}){
  return vm.createContext({ console:{ warn(){},error(){} },setTimeout,clearTimeout,Set,Date,URL,URLSearchParams,TextEncoder,TextDecoder,Uint8Array,crypto:webcrypto,...extra });
}
function functions(ctx, filename, names){
  const source=readFileSync(new URL('../'+filename,import.meta.url),'utf8');
  const ast=ts.createSourceFile(filename,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
  const declarations=ast.statements.filter(node=>ts.isFunctionDeclaration(node) && names.includes(node.name?.text));
  assert.equal(declarations.length,names.length,'Missing production function');
  vm.runInContext(declarations.map(node=>node.getText(ast)).join('\n'),ctx);
}
function failingSaveContext(message='Network request failed'){
  const statuses=[];
  const ctx=context({store:{_dirty:{shows:new Set(['pending'])},events:[{id:'pending'}]},currentOrgId:'old',syncDirty:true,dbRemoteLoading:false,dbSyncInProgress:false,
    syncActive:()=>true,getSupabase:()=>({}),cloneDirty:value=>({shows:new Set(value.shows)}),isEmptyDirty:value=>!value?.shows?.size,
    pushToSupabaseV2:async()=>{throw Error(message)},syncSetStatus:status=>statuses.push(status),syncMarkLastSync(){},scheduleSyncRetry(){},db:{write(){}},toast(){}});
  functions(ctx,'js/db.js',['pushToSupabase','flushDirtyNow','ensureWorkspaceSaved']);
  return {ctx,statuses};
}

test('a failed save returns false and preserves edits for retry',async()=>{
  const {ctx,statuses}=failingSaveContext();
  assert.equal(await ctx.flushDirtyNow(),false);
  assert.equal(ctx.store._dirty.shows.has('pending'),true);
  assert.equal(statuses.at(-1),'error');
});
test('a foreign key failure preserves local edits instead of replacing them with cloud',async()=>{
  const {ctx,statuses}=failingSaveContext('foreign key constraint 23503');
  assert.equal(await ctx.flushDirtyNow(),false);
  assert.equal(ctx.store.events[0].id,'pending');
  assert.equal(ctx.store._dirty.shows.has('pending'),true);
  assert.equal(statuses.includes('synced'),false);
});
test('organisation switching aborts when the existing save fails',async()=>{
  const {ctx}=failingSaveContext();
  let teardown=false;
  ctx.syncTeardown=()=>{teardown=true};
  functions(ctx,'js/auth.js',['loadOrganisationWorkspace']);
  await assert.rejects(ctx.loadOrganisationWorkspace('new','New'),/have not reached/);
  assert.equal(ctx.currentOrgId,'old');
  assert.equal(teardown,false);
  assert.equal(ctx.store._dirty.shows.has('pending'),true);
});
test('combined organisation loading aborts before clearing unsaved changes',async()=>{
  const {ctx}=failingSaveContext();
  let fetched=false;
  ctx.fetchMergedPayload=async()=>{fetched=true};
  functions(ctx,'js/db-v2-load.js',['loadMergedOrganisations']);
  await assert.rejects(ctx.loadMergedOrganisations(['old','new'],{}),/have not reached/);
  assert.equal(fetched,false);
  assert.equal(ctx.store._dirty.shows.has('pending'),true);
});
test('a combined-view create asks for an organisation without adding a show',async()=>{
  let picked=false;
  const ctx=context({store:{multiOrgView:true,events:[]},chooseOrganisationForEdit:()=>{picked=true;return true}});
  functions(ctx,'js/shows.js',['sheetEvent']);
  await ctx.sheetEvent();
  assert.equal(picked,true);
  assert.equal(ctx.store.events.length,0);
});
test('a stale form cannot report a saved show in the combined view',()=>{
  const messages=[];
  const ctx=context({store:{multiOrgView:true,events:[]},toast:message=>messages.push(message)});
  functions(ctx,'js/shows.js',['saveEvent']);
  ctx.saveEvent();
  assert.equal(ctx.store.events.length,0);
  assert.match(messages[0],/Choose one organisation/);
});
test('combined refresh cannot replace dirty local rows',()=>{
  const ctx=context({store:{events:[{id:'pending'}]},hasPendingDirtySync:()=>true});
  functions(ctx,'js/db-v2-load.js',['applyMergedPayloadToStore']);
  assert.throws(()=>ctx.applyMergedPayloadToStore({},null,[],{},'',{}),/Save your changes/);
  assert.equal(ctx.store.events[0].id,'pending');
});
test('signup preserves an invite after normal URL cleanup',async()=>{
  const saved=new Map();let signup;
  const location={origin:'https://operate.test',pathname:'/',search:'?invite=reference',hash:''};
  const ctx=context({window:{},location,sessionStorage:{getItem:key=>saved.get(key),setItem:(key,value)=>saved.set(key,value)},
    history:{replaceState(_a,_b,path){location.search=new URL(path,location.origin).search}},getAllowedEmail:()=>'',setRememberAuthSession(){},
    getSupabase:()=>({auth:{signUp:async options=>(signup=options,{data:{session:null}})}})});
  vm.runInContext(readFileSync(new URL('../js/auth.js',import.meta.url),'utf8'),ctx);
  ctx.stashInviteFromUrl();
  await ctx.submitAccountAuth('signup','user@example.test','long-example-password',false);
  assert.equal(signup.options.emailRedirectTo,'https://operate.test/?invite=reference');
});
test('invite acceptance uses the live RPC parameter and leaves current edits in their organisation',async()=>{
  let request;let changed=false;
  const ctx=context({getSupabase:()=>({rpc:async(name,args)=>(request={name,args},{data:'joined-org',error:null})}),
    V2_RPC:{acceptInvite:'accept_organisation_invite_v2'},clearPendingInviteRef(){},setStoredOrgId(){changed=true},toast(){}});
  functions(ctx,'js/auth.js',['acceptInvite']);
  assert.equal(await ctx.acceptInvite('ABCDEFGH'),'joined-org');
  assert.deepEqual({...request.args},{p_invite_ref:'ABCDEFGH'});
  assert.equal(changed,false);
});
test('new invoices wait for a server number and do not advance a local shared counter',()=>{
  const scopes=[];
  const ctx=context({store:{settings:{invoiceSeq:1,baseCurrency:'GBP',billing:{name:'Team'}},invoices:[]},
    chooseOrganisationForEdit:()=>false,sel:{event:()=>({finance:{fee:100},venue:'Venue'})},fmtDate:()=>'',uid:()=>webcrypto.randomUUID(),todayISO:()=>'2026-12-11',persist:scope=>scopes.push(scope),openView(){}});
  functions(ctx,'js/app.js',['createInvoiceFromEvent']);
  ctx.createInvoiceFromEvent('show');
  assert.equal(ctx.store.invoices[0].number,'Pending sync');
  assert.equal(ctx.store.settings.invoiceSeq,1);
  assert.deepEqual(scopes,['invoices']);
});
test('invoice payment status can be cleared again before the transactional save',()=>{
  const ctx=context({store:{invoices:[{id:'invoice',eventId:'show',status:'paid'}]},
    sel:{event:()=>ctx.event},event:{finance:{paid:true}},haptic(){},persist(){},renderView(){},toast(){}});
  functions(ctx,'js/app.js',['setInvStatus']);
  ctx.setInvStatus('invoice','sent');
  assert.equal(ctx.event.finance.paid,false);
});
test('PIN hashes are salted and reject an incorrect PIN',async()=>{
  const ctx=context();
  functions(ctx,'js/state.js',['pinHash','securePinHash','verifyPinHash']);
  const first=await ctx.securePinHash('1234');
  const second=await ctx.securePinHash('1234');
  assert.notEqual(first,second);
  assert.equal(await ctx.verifyPinHash('1234',first),true);
  assert.equal(await ctx.verifyPinHash('9999',first),false);
  assert.equal(await ctx.verifyPinHash('1234',ctx.pinHash('1234')),true);
});
function edgeSecurity(extra={}){
  const ctx=context({Response,Request,jsonResponse:(body,status=200)=>new Response(JSON.stringify(body),{status}),...extra});
  const source=readFileSync(new URL('../supabase/functions/_shared/security.ts',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/\bexport /g,'');
  vm.runInContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText,ctx);
  return ctx;
}
test('rate limiting fails closed when the database check is unavailable',async()=>{
  const ctx=edgeSecurity();
  await assert.rejects(ctx.consumeRate({rpc:async()=>({data:null,error:{message:'missing'}})},'automation',40),/rate_limit_unavailable/);
  await assert.rejects(ctx.consumeRate({rpc:async()=>({data:false,error:null})},'automation',40),/rate_limited/);
});
test('edge functions reject cross-organisation callers and members sending invites',async()=>{
  const ctx=edgeSecurity();
  const client=role=>({from:()=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:role?{member_role:role}:null,error:null})})});
  await assert.rejects(ctx.requireOrganisation(client(null),'user',webcrypto.randomUUID()),/forbidden/);
  await assert.rejects(ctx.requireOrganisation(client('crew'),'user',webcrypto.randomUUID(),true),/forbidden/);
  await ctx.requireOrganisation(client('manager'),'user',webcrypto.randomUUID(),true);
});
test('request size enforcement checks actual bytes even without Content-Length',async()=>{
  const ctx=edgeSecurity();
  await assert.rejects(ctx.limitedBody(new Request('https://operate.test',{method:'POST',body:'12345'}),4),/request_too_large/);
});

function proxyContext({role='crew',rateError=null,env={},onFetch=()=>{}}={}){
  const client={auth:{getUser:async()=>({data:{user:{id:'user',email_confirmed_at:'2026-12-01'}},error:null})},
    from:()=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:role?{member_role:role}:null,error:null})}),
    rpc:async()=>({data:!rateError,error:rateError})};
  const ctx=edgeSecurity({FormData,Blob,AbortSignal,Deno:{env:{get:key=>env[key] || ''}},createClient:()=>client,
    corsHeaders:{},fetch:async(_url,options)=>{onFetch(options);return new Response('{}')},Object});
  const source=readFileSync(new URL('../supabase/functions/_shared/automation.ts',import.meta.url),'utf8')
    .replace(/^import .*;\n/gm,'').replace(/\bexport /g,'');
  vm.runInContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText,ctx);
  return ctx;
}
test('the proxy never forwards a request when membership is missing',async()=>{
  let forwarded=false;
  const ctx=proxyContext({role:null,onFetch:()=>{forwarded=true}});
  const response=await ctx.handleAutomation(new Request('https://operate.test?action=calendar',{
    method:'POST',headers:{Authorization:'Bearer test','Content-Type':'application/json'},body:JSON.stringify({organisation_id:webcrypto.randomUUID()})}));
  assert.equal(response.status,403);
  assert.equal(forwarded,false);
});
test('the proxy rejects a rate-check failure without calling Make',async()=>{
  let forwarded=false;
  const ctx=proxyContext({rateError:{message:'unavailable'},env:{MAKE_CALENDAR_WEBHOOK_URL:'https://hook.eu2.make.com/example',MAKE_WEBHOOK_API_KEY:'test-only'},onFetch:()=>{forwarded=true}});
  const response=await ctx.handleAutomation(new Request('https://operate.test?action=calendar',{
    method:'POST',headers:{Authorization:'Bearer test','Content-Type':'application/json'},body:JSON.stringify({organisation_id:webcrypto.randomUUID()})}));
  assert.equal(response.status,503);
  assert.equal(forwarded,false);
});
test('the proxy removes repeated organisation fields before forwarding an authorised form',async()=>{
  let forwarded;
  const ownOrg=webcrypto.randomUUID(),form=new FormData();
  form.append('organisation_id',webcrypto.randomUUID());
  form.append('organisation_id',ownOrg);
  const ctx=proxyContext({env:{MAKE_ITINERARY_WEBHOOK_URL:'https://hook.eu2.make.com/example',MAKE_WEBHOOK_API_KEY:'test-only'},onFetch:options=>{forwarded=options}});
  const response=await ctx.handleAutomation(new Request('https://operate.test?action=basics',{
    method:'POST',headers:{Authorization:'Bearer test'},body:form}));
  assert.equal(response.status,200);
  assert.deepEqual(forwarded.body.getAll('organisation_id'),[ownOrg]);
  assert.equal(forwarded.headers['x-make-apikey'],'test-only');
});

test('the production connection policy permits the configured currency feed',()=>{
  const currency=readFileSync(new URL('../src/engine/currency.ts',import.meta.url),'utf8');
  const url=currency.match(/FRANKFURTER_URL = '([^']+)'/)[1];
  const config=readFileSync(new URL('../netlify.toml',import.meta.url),'utf8');
  const destinations=config.match(/connect-src ([^;]+);/)[1].split(/\s+/);
  assert.ok(destinations.includes(new URL(url).origin));
});
