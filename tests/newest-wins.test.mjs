/* Exercise the production sync planner against isolated PostgreSQL, including
   conflicts, rollback, retries, invoice privileges and nested deletions. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { createRegressionDatabase } from '../scripts/database-regressions.mjs';

const db = await createRegressionDatabase();
after(() => db.close());
const uuid = () => webcrypto.randomUUID();
const read = file => readFileSync(new URL('../'+file,import.meta.url),'utf8');

async function fixture(){
  const user=uuid(), org=uuid(), note=uuid(), show=uuid(), artistA=uuid(), artistB=uuid();
  await db.exec('RESET ROLE');
  await db.query('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,now())',[user,user+'@test.invalid']);
  await db.query('INSERT INTO public.organisations(id,organisation_name) VALUES($1,$2)',[org,'Sync regression']);
  await db.query('INSERT INTO public.organisation_settings(organisation_id) VALUES($1)',[org]);
  await db.query("INSERT INTO public.organisation_members(organisation_id,user_id,member_role) VALUES($1,$2,'owner')",[org,user]);
  await db.query("INSERT INTO public.notes(id,organisation_id,note_title,note_body) VALUES($1,$2,'Original','')",[note,org]);
  await db.query("INSERT INTO public.artists(id,organisation_id,display_name,is_default) VALUES($1,$3,'Artist A',true),($2,$3,'Artist B',false)",[artistA,artistB,org]);
  await db.query('INSERT INTO public.shows(id,organisation_id,primary_artist_id,show_date) VALUES($1,$2,$3,$4)',[show,org,artistB,'2026-12-29']);
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[user]);
  await db.exec('SET ROLE authenticated');
  return {user,org,note,show,artistA,artistB};
}
async function snapshot(org){ return (await db.query('SELECT public.get_organisation_snapshot_v2($1) AS data',[org])).rows[0].data; }
function client(f, initial, options={}){
  const requests=[];
  let loseResponse=options.loseResponse;
  const sb={
    from(table){
      assert.equal(table,'organisation_members','no direct table writes escape the transaction');
      const query={select(){return query;},eq(){return query;},async maybeSingle(){return {data:{member_role:options.role||'owner'},error:null};}};
      return query;
    },
    async rpc(name,args){
      requests.push({name,args:JSON.parse(JSON.stringify(args))});
      assert.equal(name,'commit_organisation_changes_v2');
      try{
        const result=await db.query('SELECT public.commit_organisation_changes_v2($1,$2,$3,$4) AS data',[
          args.p_organisation_id,args.p_request_id,JSON.stringify(args.p_checks),JSON.stringify(args.p_operations)]);
        if(loseResponse){loseResponse=false;return {data:null,error:{message:'Connection lost after commit'}};}
        return {data:result.rows[0].data,error:null};
      }catch(error){ return {data:null,error:{message:error.message,code:error.code}}; }
    }
  };
  const ctx=vm.createContext({console,Set,Map,WeakMap,Date,Promise,setTimeout,clearTimeout,TextEncoder,Uint8Array,crypto:webcrypto,window:{},
    getSupabase:()=>sb,getAuthUser:async()=>({id:f.user}),isDevHardwireMode:()=>false,currentOrgId:f.org,
    db:{write(){}},notifyStore(){},showDrivers:s=>s.drivers||[],todayISO:()=>'2026-12-29',
    STORAGE_BUCKET:'operate-documents-v2',mimeFromPassKind:()=> 'application/pdf'});
  // Use the real page's classic-script order so missing runtime dependencies
  // cannot be hidden by a more complete test-only bootstrap.
  const engineModules=[...read('index.html').matchAll(/<script defer src="js\/(db-v2-[\w-]+)\.js/g)].map(match=>match[1]);
  for(const file of engineModules){
    vm.runInContext(read('js/'+file+'.js'),ctx,{filename:file+'.js'});
  }
  ctx.store={organisationId:f.org,v2:structuredClone(initial),settings:{baseCurrency:'GBP'},
    artists:initial.artists.map(a=>({id:a.id,name:a.display_name,default:a.is_default})),
    events:initial.shows.map(s=>({...ctx.showDisplay(s,null,initial.artists.find(a=>a.id===s.primary_artist_id)),
      flights:[],drivers:[],attachments:[],checklist:initial.checklist_items.filter(c=>c.show_id===s.id).map(c=>({id:c.id,label:c.item_label,done:c.is_done})),
      timeline:[],hotel:null,finance:null})),
    trips:[],notes:initial.notes.map(n=>({id:n.id,title:n.note_title,body:n.note_body})),noteFolders:[],invoices:[],ideas:[],contacts:[],itineraries:[],_gone:[],_dirty:{}};
  return {ctx,requests,sb,save:dirty=>{ctx.store._dirty=dirty;return ctx.pushToSupabaseV2(f.org,dirty);}};
}

test('stale app saves cannot overwrite a newer committed note; local edits remain',async()=>{
  const f=await fixture(), base=await snapshot(f.org);
  const a=client(f,base),b=client(f,base);
  a.ctx.store.notes[0].body='Older device';b.ctx.store.notes[0].body='Newer device';
  await b.save({notes:new Set([f.note])});
  await assert.rejects(a.save({notes:new Set([f.note])}),/changed on another device/);
  assert.equal((await snapshot(f.org)).notes[0].note_body,'Newer device');
  assert.equal(a.ctx.store.notes[0].body,'Older device');
  assert.ok(a.ctx.store._dirty.notes.has(f.note));
  assert.equal(a.ctx.store._pendingCommit,undefined,'a rolled-back transaction can be replanned');
});

test('a failed child write rolls back a preceding parent update',async()=>{
  const f=await fixture(),base=await snapshot(f.org),c=client(f,base);
  const original=c.ctx.store.v2;
  c.ctx.store.events[0].eventName='Must not persist';
  c.ctx.store.events[0].checklist=[{id:uuid(),label:null,done:false}];
  await assert.rejects(c.save({shows:new Set([f.show])}),/null value/);
  assert.equal((await snapshot(f.org)).shows[0].event_name,null);
  assert.ok(c.ctx.store._dirty.shows.has(f.show));
  assert.equal(c.ctx.store.v2,original,'failed staging does not replace the acknowledged snapshot');
});

test('a lost response retries the identical request without another write',async()=>{
  const f=await fixture(),c=client(f,await snapshot(f.org),{loseResponse:true});
  c.ctx.store.notes[0].body='Saved exactly once';
  await assert.rejects(c.save({notes:new Set([f.note])}),/Connection lost/);
  const revision=(await snapshot(f.org)).notes[0].updated_at;
  assert.ok(c.ctx.store._pendingCommit);
  await c.save({notes:new Set([f.note])});
  assert.equal(c.requests[0].args.p_request_id,c.requests[1].args.p_request_id);
  assert.deepEqual(c.requests[0].args,c.requests[1].args);
  assert.equal((await snapshot(f.org)).notes[0].updated_at,revision);
  assert.equal(c.ctx.store._pendingCommit,undefined);
});

test('the artist selected in the show is persisted instead of the default artist',async()=>{
  const f=await fixture(),c=client(f,await snapshot(f.org));
  c.ctx.store.events[0].eventName='Artist B show';
  await c.save({shows:new Set([f.show])});
  assert.equal((await snapshot(f.org)).shows[0].primary_artist_id,f.artistB);
});

test('removed accommodation, drivers, checklist and timeline rows stay removed after reload',async()=>{
  const f=await fixture(), hotel=uuid(),booking=uuid(),journey=uuid(),check=uuid(),step=uuid();
  await db.exec('RESET ROLE');
  await db.query("INSERT INTO public.hotels(id,organisation_id,hotel_name) VALUES($1,$2,'Hotel')",[hotel,f.org]);
  await db.query("INSERT INTO public.hotel_bookings(id,organisation_id,legacy_id,hotel_id,check_in_date,check_out_date) VALUES($1,$2,$3,$4,$5,$5)",[booking,f.org,'show_hotel:'+f.show,hotel,'2026-12-29']);
  await db.query('INSERT INTO public.hotel_booking_shows(organisation_id,hotel_booking_id,show_id) VALUES($1,$2,$3)',[f.org,booking,f.show]);
  await db.query("INSERT INTO public.journeys(id,organisation_id,related_show_id,legacy_id,journey_type,journey_title) VALUES($1,$2,$3,$4,'ground_transfer','Transfer')",[journey,f.org,f.show,'show_driver_journey:'+journey]);
  await db.query("INSERT INTO public.checklist_items(id,organisation_id,show_id,item_label) VALUES($1,$2,$3,'Remove')",[check,f.org,f.show]);
  await db.query("INSERT INTO public.schedule_items(id,organisation_id,show_id,schedule_item_type,item_title,scheduled_date) VALUES($1,$2,$3,'custom','Remove',$4)",[step,f.org,f.show,'2026-12-29']);
  await db.exec('SET ROLE authenticated');
  const c=client(f,await snapshot(f.org));
  c.ctx.store.events[0].checklist=[];
  await c.save({shows:new Set([f.show])});
  const fresh=await snapshot(f.org);
  assert.equal(fresh.hotel_bookings.length,0);assert.equal(fresh.hotel_booking_shows.length,0);
  assert.equal(fresh.journeys.length,0);assert.equal(fresh.checklist_items.length,0);assert.equal(fresh.schedule_items.length,0);
});

test('invoice saves and retries work without direct invoice UPDATE privileges',async()=>{
  const f=await fixture(),c=client(f,await snapshot(f.org)),id=uuid();
  c.ctx.store.invoices=[{id,eventId:f.show,date:'2026-12-29',client:'Client',currency:'GBP',lines:[{label:'Fee',amount:100}]}];
  await c.save({invoices:new Set([id])});
  assert.match(c.ctx.store.invoices[0].number,/INV-/);
  assert.equal((await snapshot(f.org)).invoice_line_items[0].unit_amount,100);
  assert.equal((await db.query("SELECT has_table_privilege('authenticated','public.invoices','UPDATE') AS allowed")).rows[0].allowed,false);
});

test('a missing commit RPC fails closed and keeps the dirty row',async()=>{
  const f=await fixture(),c=client(f,await snapshot(f.org));
  c.sb.rpc=async()=>({data:null,error:{code:'PGRST202',message:'Function not deployed'}});
  await assert.rejects(c.save({notes:new Set([f.note])}),/Function not deployed/);
  assert.ok(c.ctx.store._dirty.notes.has(f.note));
});

test('new local edits made after a lost response are saved after idempotent replay',async()=>{
  const f=await fixture(),c=client(f,await snapshot(f.org),{loseResponse:true});
  c.ctx.store.notes[0].body='First version';
  await assert.rejects(c.save({notes:new Set([f.note])}),/Connection lost/);
  c.ctx.store.notes[0].body='Edited while retrying';
  const acknowledged=await c.save({notes:new Set([f.note])});
  assert.deepEqual(Object.keys(acknowledged),[],'replay must not acknowledge the newer edit');
  await c.save({notes:new Set([f.note])});
  assert.equal((await snapshot(f.org)).notes[0].note_body,'Edited while retrying');
});

test('a rolled-back replay clears its request so conflict review can replan it',async()=>{
  const f=await fixture(),c=client(f,await snapshot(f.org));
  c.ctx.store.notes[0].body='Pending version';
  const realRpc=c.sb.rpc;
  c.sb.rpc=async()=>({data:null,error:{message:'Network failed before sending'}});
  await assert.rejects(c.save({notes:new Set([f.note])}),/Network failed/);
  assert.ok(c.ctx.store._pendingCommit);
  await db.query("UPDATE public.notes SET note_body='Other writer' WHERE id=$1",[f.note]);
  c.sb.rpc=realRpc;
  await assert.rejects(c.save({notes:new Set([f.note])}),/changed on another device/);
  assert.equal(c.ctx.store._pendingCommit,undefined);
  assert.equal(c.ctx.store.notes[0].body,'Pending version');
});

test('crew checklist and custom timeline saves touch only operational rows',async()=>{
  const f=await fixture(),check=uuid(),step=uuid();
  await db.exec('RESET ROLE');
  await db.query("INSERT INTO public.checklist_items(id,organisation_id,show_id,item_label) VALUES($1,$2,$3,'Crew task')",[check,f.org,f.show]);
  await db.query("INSERT INTO public.schedule_items(id,organisation_id,show_id,schedule_item_type,item_title) VALUES($1,$2,$3,'custom','Crew step')",[step,f.org,f.show]);
  await db.query("UPDATE public.organisation_members SET member_role='crew' WHERE organisation_id=$1 AND user_id=$2",[f.org,f.user]);
  await db.exec('SET ROLE authenticated');
  const base=await snapshot(f.org),c=client(f,base,{role:'crew'});
  c.ctx.store.events[0].checklist[0].done=true;
  c.ctx.store.events[0].timeline=[{id:step,title:'Crew step',done:true,time:'12:00'}];
  await c.save({checklist_items:new Set([check]),schedule_items:new Set([step])});
  const fresh=await snapshot(f.org);
  assert.equal(fresh.checklist_items[0].is_done,true);
  assert.equal(fresh.schedule_items[0].is_done,true,'custom step is not mistaken for a deleted calendar marker');
  assert.equal(fresh.shows[0].updated_at,base.shows[0].updated_at);
  assert.ok(c.requests[0].args.p_operations.every(op=>['checklist_items','schedule_items'].includes(op.table)));
});

test('removing an attachment deletes its link while preserving the retained attachment',async()=>{
  const f=await fixture(),keep=uuid(),remove=uuid(),keepLink=uuid(),removeLink=uuid();
  await db.exec('RESET ROLE');
  for(const [file,link] of [[keep,keepLink],[remove,removeLink]]){
    await db.query('INSERT INTO public.files(id,organisation_id,storage_path) VALUES($1,$2,$3)',[file,f.org,f.org+'/'+file+'.pdf']);
    await db.query('INSERT INTO public.show_files(id,organisation_id,show_id,file_id) VALUES($1,$2,$3,$4)',[link,f.org,f.show,file]);
  }
  await db.exec('SET ROLE authenticated');
  const c=client(f,await snapshot(f.org));
  c.ctx.store.events[0].attachments=[{id:keep,name:'Retain.pdf',_storagePath:f.org+'/'+keep+'.pdf'}];
  await c.save({shows:new Set([f.show])});
  const fresh=await snapshot(f.org);
  assert.deepEqual(fresh.show_files.map(link=>link.file_id),[keep]);
  assert.equal(fresh.show_files[0].id,keepLink,'link identity is preserved');
  assert.equal(fresh.files.length,2,'removing a link does not destroy potentially shared file bytes');
});

test('a removed boarding pass stays unlinked when its journey is saved',async()=>{
  const f=await fixture(),journey=uuid(),file=uuid(),ticket=uuid();
  await db.exec('RESET ROLE');
  await db.query("INSERT INTO public.journeys(id,organisation_id,journey_type,journey_title) VALUES($1,$2,'rail','Train')",[journey,f.org]);
  await db.query('INSERT INTO public.files(id,organisation_id,storage_path) VALUES($1,$2,$3)',[file,f.org,f.org+'/'+file+'.pdf']);
  await db.query('INSERT INTO public.travel_tickets(id,organisation_id,journey_id,file_id) VALUES($1,$2,$3,$4)',[ticket,f.org,journey,file]);
  await db.exec('SET ROLE authenticated');
  const c=client(f,await snapshot(f.org));
  c.ctx.store.events.push({id:journey,kind:'travel',type:'rail',travelType:'rail',title:'Train',date:'2026-12-29',start:'10:00',end:'11:00',from:'A',to:'B',passes:[],passengers:[]});
  await c.save({journeys:new Set([journey])});
  const fresh=await snapshot(f.org);
  assert.equal(fresh.journeys.length,1);assert.equal(fresh.travel_tickets.length,0);
  assert.equal(fresh.files.length,1);
});

test('a new local ID cannot overwrite a row created after its snapshot',async()=>{
  const f=await fixture(),base=await snapshot(f.org),id=uuid(),c=client(f,base);
  c.ctx.store.notes.push({id,title:'Local',body:'Local only'});
  await db.query("INSERT INTO public.notes(id,organisation_id,note_title,note_body) VALUES($1,$2,'Remote','Must survive')",[id,f.org]);
  await assert.rejects(c.save({notes:new Set([id])}),/changed on another device/);
  assert.equal((await snapshot(f.org)).notes.find(n=>n.id===id).note_body,'Must survive');
});

test('deleting a show cannot silently cascade a newer child edit from another device',async()=>{
  const f=await fixture(),id=uuid();
  await db.query("INSERT INTO public.checklist_items(id,organisation_id,show_id,item_label) VALUES($1,$2,$3,'Original')",[id,f.org,f.show]);
  const c=client(f,await snapshot(f.org));
  c.ctx.store.events=[];
  await db.query("UPDATE public.checklist_items SET item_label='Newer task' WHERE id=$1",[id]);
  await assert.rejects(c.save({shows:new Set([f.show])}),/changed on another device/);
  assert.equal((await snapshot(f.org)).checklist_items[0].item_label,'Newer task');
  assert.equal((await snapshot(f.org)).shows.length,1);
});

test('the production page loads room persistence and saves notes-only hotel rooms',async()=>{
  const f=await fixture(),c=client(f,await snapshot(f.org)),room=uuid();
  c.ctx.store.events[0].hotel={name:'Hotel',checkin:'2026-12-29',checkout:'2026-12-30',checkInTime:'14:00',checkOutTime:'11:00',
    rooms:[{id:room,notes:'Accessible room required'}]};
  await c.save({shows:new Set([f.show])});
  const fresh=await snapshot(f.org);
  assert.equal(fresh.hotel_booking_rooms[0].room_notes,'Accessible room required');
  assert.equal(fresh.hotel_booking_rooms[0].id,room);
  assert.equal(fresh.hotel_bookings[0].check_in_time,'14:00:00');
  assert.equal(fresh.hotel_bookings[0].check_out_time,'11:00:00');
});

test('a conflict uses a code the REST layer returns once instead of retrying forever',async()=>{
  const f=await fixture(),base=await snapshot(f.org),a=client(f,base),b=client(f,base);
  a.ctx.store.notes[0].body='First';b.ctx.store.notes[0].body='Second';
  await a.save({notes:new Set([f.note])});
  await assert.rejects(b.save({notes:new Set([f.note])}),error=>error.syncConflict===true&&error.cause.code==='PT409');
  const source=(await db.query("SELECT prosrc FROM pg_proc WHERE proname='commit_organisation_changes_v2'")).rows[0].prosrc;
  assert.doesNotMatch(source,/40001/);
});

test('saving settings with existing exchange rates is not mistaken for a conflict',async()=>{
  const f=await fixture();
  await db.exec('RESET ROLE');
  // The hosted database has this column; the repository baseline does not yet.
  await db.exec('ALTER TABLE public.organisation_settings ADD COLUMN IF NOT EXISTS store_sequence integer NOT NULL DEFAULT 1');
  await db.query("INSERT INTO public.organisation_exchange_rates(organisation_id,currency_code,rate_to_base) VALUES($1,'EUR',0.8)",[f.org]);
  await db.exec('SET ROLE authenticated');
  const c=client(f,await snapshot(f.org));
  c.ctx.resolvePrefsUserId=async()=>f.user;
  c.ctx.store.settings.fx={EUR:0.85};
  await c.save({settings:'*'});
  assert.equal(Number((await snapshot(f.org)).organisation_exchange_rates[0].rate_to_base),0.85);
  c.ctx.store.settings.fx={EUR:0.86};
  await c.save({settings:'*'});
  assert.equal(Number((await snapshot(f.org)).organisation_exchange_rates[0].rate_to_base),0.86);
});
