import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

/* A failed save must keep its growing delay, not restart every 300ms. */
test('a failed push keeps its backoff',async()=>{
  const source=readFileSync(new URL('../js/db.js',import.meta.url),'utf8');
  const start=source.indexOf('async function pushToSupabase(');
  const delays=[];
  const ctx=vm.createContext({console:{error(){}},Date,store:{_dirty:{notes:new Set(['n'])}},syncDirty:true,syncTimer:null,syncRetryDelay:0,
    dbSyncInProgress:false,dbRemoteLoading:false,lastPushAt:0,PUSH_ECHO_MS:0,getSupabase:()=>({}),syncSetStatus(){},syncMarkLastSync(){},toast(){},
    cloneDirty:d=>d,isEmptyDirty:()=>false,db:{write(){}},scheduleSyncRetry:d=>delays.push(d),clearTimeout,setTimeout,
    pushToSupabaseV2:async()=>{throw new Error('offline');}});
  vm.runInContext(source.slice(start,source.indexOf('async function loadFromSupabase(',start)),ctx);
  assert.equal(await ctx.pushToSupabase('org'),false);
  assert.deepEqual(delays,[undefined]);
});
