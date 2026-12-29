import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function load(ctx,file,names){
  const source=readFileSync(new URL('../'+file,import.meta.url),'utf8');
  const ast=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
  const found=ast.statements.filter(n=>ts.isFunctionDeclaration(n)&&names.includes(n.name?.text));
  assert.equal(found.length,names.length);
  vm.runInContext(found.map(n=>n.getText(ast)).join('\n'),ctx);
}
const tick=()=>new Promise(resolve=>setTimeout(resolve,5));

test('a failed IndexedDB transaction retains the only bytes and does not spin on retries',async()=>{
  let writes=0,attempts=0;
  const ctx=vm.createContext({Date,Promise,_idb:()=>{attempts++;return Promise.reject(new Error('QuotaExceededError'));},db:{write(){writes++;}}});
  load(ctx,'js/db.js',['idbSet','eachBlobAtt','stashBlobs']);
  const att={id:'file',data:'data:image/png;base64,SGVsbG8='};
  ctx.stashBlobs({events:[{attachments:[att]}]});
  await tick();
  assert.equal(att._idb,undefined);assert.equal(att._idbSaved,false);
  assert.equal(att.data,'data:image/png;base64,SGVsbG8=');
  assert.equal(writes,0);assert.equal(attempts,1);
  ctx.stashBlobs({events:[{attachments:[att]}]});await tick();assert.equal(attempts,1);
});

test('a successful blob write removes the redundant bytes only after transaction completion',async()=>{
  let finish,serialized;
  const tx={objectStore:()=>({put(){}})};
  const ctx=vm.createContext({Date,Promise,IDB_STORE:'blobs',_idb:async()=>({transaction:()=>{finish=()=>tx.oncomplete();return tx;}}),
    db:{write(state){serialized=JSON.stringify(state,function(k,v){return k==='data'&&this._idb?undefined:v;});}}});
  load(ctx,'js/db.js',['idbSet','eachBlobAtt','stashBlobs']);
  const att={id:'file',data:'data:image/png;base64,SGVsbG8='};
  ctx.stashBlobs({events:[{attachments:[att]}]});await tick();assert.equal(att._idb,undefined);assert.equal(serialized,undefined);
  finish();await tick();assert.equal(att._idb,true);assert.equal(JSON.parse(serialized).events[0].attachments[0].data,undefined);
});

test('a boarding-pass upload failure propagates and preserves the local file',async()=>{
  const ctx=vm.createContext({passStoragePath:()=>null,isSupabaseConfigured:()=>true,currentOrgId:'org',mimeFromPassKind:()=> 'image/png',uploadFileDataUrl:async()=>{throw new Error('Offline');}});
  load(ctx,'js/db.js',['ensurePassUploaded']);
  const att={id:'file',kind:'image',data:'data:image/png;base64,SGVsbG8='};
  await assert.rejects(ctx.ensurePassUploaded(att,'show','journey'),/has not reached cloud storage/);
  assert.equal(att._storagePath,undefined);assert.equal(att.data,'data:image/png;base64,SGVsbG8=');
});

test('partial driver updates preserve an existing contact email and notes',async()=>{
  let saved;
  const ctx=vm.createContext({Map,Object,String,store:{v2:{contacts:[{id:'id',display_name:'A Person',phone_number:'123',email_address:'a@example.invalid',contact_notes:'Important'}]}},
    isUuid:()=>true,v2UpsertOneByLegacy:async(_s,_t,_o,row)=>(saved=row,row)});
  load(ctx,'js/db-v2-push.js',['v2EnsureContact']);
  await ctx.v2EnsureContact({},'org',{name:'A Person',phone:'123'},new Map());
  assert.equal(saved.email_address,'a@example.invalid');assert.equal(saved.contact_notes,'Important');
  await ctx.v2EnsureContact({},'org',{id:'id',name:'A Person',email:'',notes:''},new Map());
  assert.equal(saved.email_address,null);assert.equal(saved.contact_notes,null,'intentional clearing still works');
});

test('unknown required columns fail instead of being silently removed from the save',async()=>{
  let calls=0;
  const ctx=vm.createContext({Error,Array,String,Object});load(ctx,'js/db-v2-repo.js',['v2RepoThrow','v2RepoUpsert']);
  const row={id:'booking',booking_notes:'Must not disappear'};
  const sb={from:()=>({upsert:()=>({select:async()=>{calls++;return {error:{code:'PGRST204',message:'Unknown booking_notes'}};}})})};
  await assert.rejects(ctx.v2RepoUpsert(sb,'hotel_bookings',row),/Unknown booking_notes/);
  assert.equal(calls,1);assert.equal(row.booking_notes,'Must not disappear');
});

test('realtime patches and deletes use the actual primary keys',()=>{
  const ctx=vm.createContext({store:{v2:{show_advances:[{show_id:'show',stage_name:'Old'}],hotel_booking_shows:[{hotel_booking_id:'hotel',show_id:'show'}]}},Array,Object});
  load(ctx,'js/db-v2-repo.js',['v2RepoRowKeys','v2RepoPatchLocal','v2RepoRemoveLocal']);
  ctx.v2RepoPatchLocal('show_advances',{show_id:'show',stage_name:'New'});
  assert.equal(ctx.store.v2.show_advances[0].stage_name,'New');
  ctx.v2RepoRemoveLocal('hotel_booking_shows',{hotel_booking_id:'hotel',show_id:'show'});
  assert.equal(ctx.store.v2.hotel_booking_shows.length,0);
});

test('travel offsets survive date/time mapping',()=>{
  const ctx=vm.createContext({Date,String});load(ctx,'js/db-v2-maps.js',['v2ParseTs','v2TimeFromTs','v2CombineDateTime']);
  assert.equal(ctx.v2CombineDateTime('2026-07-10','2026-07-10T10:00:00+02:00'),'2026-07-10T08:00:00.000Z');
  assert.equal(ctx.v2CombineDateTime('2026-07-10','2026-07-10T10:00:00-05:00'),'2026-07-10T15:00:00.000Z');
});

test('realtime and manual pulls cannot replace revisions while local edits are pending',async()=>{
  let patched=0,reloaded=0;
  const ctx=vm.createContext({store:{organisationId:'org',_dirty:{notes:new Set(['note'])},v2:{notes:[{id:'note',updated_at:'original'}]}},
    currentOrgId:'org',hasPendingDirtySync:()=>true,isEmptyDirty:()=>false,getSupabase:()=>({}),
    v2RepoPatchLocal(){patched++;},scheduleLocalRealtimeRefresh(){reloaded++;},toast(){}});
  load(ctx,'js/sync.js',['onRealtimePostgresChange','syncPullNow']);
  load(ctx,'js/db.js',['loadFromSupabase']);
  ctx.onRealtimePostgresChange('org','notes',{eventType:'UPDATE',new:{id:'note',updated_at:'newer'}});
  assert.equal(patched,0);assert.equal(reloaded,0);assert.equal(ctx.store._remoteRefreshPending,true);
  assert.equal(await ctx.syncPullNow({quiet:true}),false);
  await assert.rejects(ctx.loadFromSupabase('org'),/pending changes/);
  assert.equal(ctx.store.v2.notes[0].updated_at,'original');
});

test('an edit made during a cloud fetch keeps its original comparison snapshot',async()=>{
  let release;
  const original={notes:[{id:'note',updated_at:'original'}]};
  const ctx=vm.createContext({Set,Map,Date,Array,Object,window:{},store:{organisationId:'org',settings:{},events:[],notes:[],_dirty:{},_gone:[],v2:original},
    v2RepoFetchOrg:()=>new Promise(resolve=>{release=resolve;}),composeViewFromV2:async()=>({settings:{}})});
  vm.runInContext(readFileSync(new URL('../js/db-v2-state.js',import.meta.url),'utf8'),ctx);
  vm.runInContext(readFileSync(new URL('../js/db-v2-load.js',import.meta.url),'utf8'),ctx);
  const pending=ctx.loadFromSupabaseV2('org',{});
  ctx.store._dirty={notes:new Set(['note'])};ctx.store.notes=[{id:'note',body:'Typed during fetch'}];
  release({notes:[{id:'note',updated_at:'newer'}]});
  await assert.rejects(pending,/Edits were made during refresh/);
  assert.equal(ctx.store.v2,original);assert.equal(ctx.store.notes[0].body,'Typed during fetch');
});

test('failed conflict recovery keeps the local edits and dirty flags',async()=>{
  const ctx=vm.createContext({store:{organisationId:'org',_syncConflict:true,_dirty:{notes:new Set(['note'])},notes:[{id:'note',body:'Unsaved'}]},
    currentOrgId:'org',getSupabase:()=>({}),v2RepoFetchOrg:async()=>{throw new Error('Offline');}});
  load(ctx,'js/sync.js',['resolveWorkspaceConflict']);
  await assert.rejects(ctx.resolveWorkspaceConflict('cloud'),/Offline/);
  assert.equal(ctx.store._syncConflict,true);assert.equal(ctx.store._dirty.notes.has('note'),true);
  assert.equal(ctx.store.notes[0].body,'Unsaved');
});

test('cloud conflict recovery rolls back local flags if composing the cloud copy fails',async()=>{
  const ctx=vm.createContext({Set,Map,Date,Array,Object,window:{},store:{organisationId:'org',settings:{},_gone:[],v2:{notes:[]},
    _syncConflict:true,_dirty:{notes:new Set(['note'])},notes:[{id:'note',body:'Unsaved'}]},currentOrgId:'org',
    getSupabase:()=>({}),v2RepoFetchOrg:async()=>({notes:[]}),db:{write(){}},
    loadFromSupabaseV2:async()=>{throw new Error('Could not compose files');}});
  vm.runInContext(readFileSync(new URL('../js/db-v2-state.js',import.meta.url),'utf8'),ctx);
  load(ctx,'js/sync.js',['resolveWorkspaceConflict']);
  await assert.rejects(ctx.resolveWorkspaceConflict('cloud'),/Could not compose/);
  assert.equal(ctx.store._syncConflict,true);assert.equal(ctx.store._dirty.notes.has('note'),true);
  assert.equal(ctx.store.notes[0].body,'Unsaved');
  assert.equal(ctx.store._conflictBackup.notes[0].body,'Unsaved');
});
