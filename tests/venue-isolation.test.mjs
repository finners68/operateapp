import test from 'node:test';
import assert from 'node:assert/strict';

const mem=new Map(),events=new Map();
globalThis.localStorage={getItem:k=>mem.get(k)||null,setItem:(k,v)=>mem.set(k,String(v)),removeItem:k=>mem.delete(k)};
globalThis.window={OPERATE_CONFIG:{SUPABASE_URL:'https://test.supabase.co',REQUIRE_AUTH:true},authUser:{id:'alice'},store:{organisationId:'org-a'},
  addEventListener:(name,fn)=>events.set(name,fn),toast(){}};
mem.set('operate_venue_v1',JSON.stringify({v:1,profile:{name:'Unclaimed private venue'},artists:[],bookings:[]}));
const v=await import('../src/venue/venueStore.ts');

test('legacy venue data is preserved without assigning it to a signed-in account',()=>{
  assert.equal(v.getVenue().profile.name,'');assert.ok(mem.has('operate_venue_v1'));
});
test('accounts and organisations get independent venue caches',()=>{
  v.saveProfile({name:'Alice A'});const aliceKey=v.venueStorageKey();
  window.store={organisationId:'org-b'};assert.equal(v.getVenue().profile.name,'');v.saveProfile({name:'Alice B'});
  window.authUser={id:'bob'};window.store={organisationId:'org-a'};assert.equal(v.getVenue().profile.name,'');v.saveProfile({name:'Bob A'});
  window.authUser={id:'alice'};window.store={organisationId:'org-a'};assert.equal(v.getVenue().profile.name,'Alice A');
  assert.equal(JSON.parse(mem.get(aliceKey)).profile.name,'Alice A');
});
test('a stale action cannot write the previous tenant state into the next tenant cache',()=>{
  window.store={organisationId:'org-b'};
  v.saveProfile({name:'Stale A action'});
  assert.equal(v.getVenue().profile.name,'Alice B');
  assert.equal(JSON.parse(mem.get(v.venueStorageKey())).profile.name,'Alice B');
});
test('signed-out and combined views expose no venue records and cannot persist edits',()=>{
  window.authUser=null;window.clearVenueSession();assert.equal(v.getVenue().profile.name,'');assert.equal(v.venueStorageKey(),null);
  const size=mem.size;v.saveProfile({name:'Signed out'});assert.equal(mem.size,size);assert.equal(v.getVenue().profile.name,'');
  window.authUser={id:'alice'};window.store={organisationId:'org-a',multiOrgView:true};assert.equal(v.venueStorageKey(),null);assert.equal(v.getVenue().profile.name,'');
});
test('storage failure keeps the previously durable venue state',()=>{
  window.store={organisationId:'org-a'};assert.equal(v.getVenue().profile.name,'Alice A');
  const save=localStorage.setItem;localStorage.setItem=()=>{throw new Error('Quota full');};
  v.saveProfile({name:'Not durable'});localStorage.setItem=save;
  assert.equal(v.getVenue().profile.name,'Alice A');
});
