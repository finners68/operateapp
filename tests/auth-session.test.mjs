import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

// Independent sessionStorage, shared auth BroadcastChannel: two real browser
// tabs when “Remember me” is off. No credentials or network are used.
const channels=new Set();
class TestBroadcastChannel {
  constructor(name){this.name=name;this.handlers=[];channels.add(this);}
  addEventListener(_event,handler){this.handlers.push(handler);}
  postMessage(data){for(const other of channels) if(other!==this&&other.name===this.name){
    for(const handler of other.handlers) queueMicrotask(()=>handler({data}));
  }}
  close(){channels.delete(this);}
}
globalThis.window={addEventListener(){},removeEventListener(){}};
globalThis.document={visibilityState:'hidden',addEventListener(){},removeEventListener(){}};
globalThis.BroadcastChannel=TestBroadcastChannel;
const {createClient}=await import('@supabase/supabase-js');
const pause=()=>new Promise(resolve=>setTimeout(resolve,30));
const user={id:'00000000-0000-4000-8000-000000000001',email:'regression@example.invalid'};

function tab(saved=new Map()){
  const opened=[],cleared=[];
  const sb=createClient('https://login-regression.supabase.co','test-publishable-key',{
    auth:{autoRefreshToken:false,persistSession:true,storage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)}},
    global:{fetch:async()=>new Response(JSON.stringify({access_token:'test-access-token',refresh_token:'test-refresh-token',
      token_type:'bearer',expires_in:3600,user}),{status:200,headers:{'Content-Type':'application/json'}})}
  });
  const ctx=vm.createContext({console:{error(){},warn(){}},setTimeout,clearTimeout,URL,URLSearchParams,
    window:{},location:{search:'',hash:'',pathname:'/',origin:'https://app.test'},localStorage:{getItem:()=>null},
    sessionStorage:{getItem:()=>null},db:{read:()=>null},getSupabase:()=>sb,getAllowedEmail:()=>'',
    isDevHardwireMode:()=>false,isAuthRequired:()=>false,boot(){}});
  vm.runInContext(readFileSync(new URL('../js/auth.js',import.meta.url),'utf8'),ctx);
  ctx.onSignedIn=async(u)=>{opened.push(u.id);ctx.window.authUser=u;};
  ctx.clearSignedInView=()=>{cleared.push(true);ctx.window.authUser=null;};
  return {sb,ctx,opened,cleared,async close(){await sb.auth.stopAutoRefresh();sb.auth.broadcastChannel?.close();}};
}

test('an auth broadcast cannot open an account in a tab without that session',async()=>{
  const a=tab(),b=tab();
  try{
    await Promise.all([a.ctx.authBoot(),b.ctx.authBoot()]);await pause();
    await a.sb.auth.signInWithPassword({email:user.email,password:'mock-server-only'});await pause();
    assert.deepEqual(a.opened,[user.id]);
    assert.deepEqual(b.opened,[],'the other tab must not start anonymous account queries from a broadcast');
    assert.equal(b.ctx.window.authUser,null);
  }finally{await a.close();await b.close();}
});

test('signing out a separate tab does not lock a still-authenticated tab',async()=>{
  const a=tab(),b=tab();
  try{
    await Promise.all([a.ctx.authBoot(),b.ctx.authBoot()]);await pause();
    await a.sb.auth.signInWithPassword({email:user.email,password:'mock-server-only'});await pause();
    a.cleared.length=0;
    await b.sb.auth.signOut({scope:'local'});await pause();
    assert.equal((await a.sb.auth.getSession()).data.session.user.id,user.id);
    assert.deepEqual(a.cleared,[],'a separate tab logout must not discard the active workspace');
    assert.equal(a.ctx.window.authUser.id,user.id);
  }finally{await a.close();await b.close();}
});

test('a shared remembered session still signs out in every tab when its stored token is removed',async()=>{
  const saved=new Map(),a=tab(saved),b=tab(saved);
  try{
    await Promise.all([a.ctx.authBoot(),b.ctx.authBoot()]);await pause();
    await a.sb.auth.signInWithPassword({email:user.email,password:'mock-server-only'});await pause();
    assert.deepEqual(a.opened,[user.id]);assert.deepEqual(b.opened,[user.id]);
    await a.sb.auth.signOut({scope:'local'});await pause();
    assert.equal(a.ctx.window.authUser,null);assert.equal(b.ctx.window.authUser,null);
    assert.equal(a.cleared.length,1);assert.equal(b.cleared.length,1);
  }finally{await a.close();await b.close();}
});

test('a workspace-load failure cannot revoke the user’s other device sessions',async()=>{
  const signedOut=[],messages=[];
  const ctx=vm.createContext({console:{error(){}},window:{},setTimeout,clearTimeout,
    OperateReact:{chromeSetAuthLoading(){},chromeShowAuth:state=>messages.push(state)},isAllowedUser:()=>true,
    getSupabase:()=>({from:()=>({select(){return this;},eq(){return this;},async maybeSingle(){return {error:new Error('Workspace request failed')};}}),
      auth:{async signOut(options){signedOut.push(options);}}}),
    toast(){},isAuthRequired:()=>false});
  vm.runInContext(readFileSync(new URL('../js/auth.js',import.meta.url),'utf8'),ctx);
  ctx.peekPendingInviteRef=()=>'';ctx.listOrganisationsForUser=async()=>[];ctx.bootApp=()=>{};
  ctx.setAuthMsg=message=>messages.push(message);
  await ctx.onSignedIn(user);
  assert.equal(signedOut.length,0);
  assert.equal(messages[0].mode,'load-error');
  assert.equal(ctx.window.authUser.id,user.id);
});

function refreshingTab(restoredSession){
  let release,firstRead=true;
  const initial=new Promise(resolve=>{release=resolve;});
  const shown=[],loading=[];
  const ctx=vm.createContext({console,setTimeout,clearTimeout,URLSearchParams,
    window:{},location:{search:'',hash:''},localStorage:{getItem:()=>null},sessionStorage:{getItem:()=>null},
    db:{read:()=>null},isAuthRequired:()=>true,isDevHardwireMode:()=>false,getAllowedEmail:()=>'',
    getSupabase:()=>({auth:{onAuthStateChange(){},async getSession(){
      if(firstRead){firstRead=false;await initial;}return {data:{session:restoredSession},error:null};
    }}}),OperateReact:{isShellMounted:()=>true,mountShell(){},chromeHideAuth(){},
      chromeShowAuth:state=>shown.push(state),chromeSetAuthLoading:busy=>loading.push(busy)}});
  vm.runInContext(readFileSync(new URL('../js/auth.js',import.meta.url),'utf8'),ctx);
  ctx.boot=()=>ctx.syncAuthChromeAfterMount();
  ctx.onSignedIn=async(u)=>{ctx.window.authUser=u;ctx.syncAuthChromeAfterMount();ctx.setAuthLoading(false);};
  return {ctx,shown,loading,release};
}

test('a stalled startup releases the loading state and offers recovery without removing edits',()=>{
  let expire;const shown=[],loading=[];
  const ctx=vm.createContext({window:{},setTimeout:fn=>(expire=fn,1),clearTimeout(){},
    store:{_dirty:{notes:new Set(['pending'])}},
    OperateReact:{chromeSetAuthLoading:value=>loading.push(value),chromeShowAuth:state=>shown.push(state)}});
  vm.runInContext(readFileSync(new URL('../js/auth.js',import.meta.url),'utf8'),ctx);
  ctx.setAuthLoading(true);expire();
  assert.equal(loading.at(-1),false);assert.equal(shown[0].mode,'load-error');
  assert.equal(ctx.store._dirty.notes.has('pending'),true);
});

test('refresh waits for a saved session without flashing the sign-in form',async()=>{
  const page=refreshingTab({user});
  const boot=page.ctx.authBoot();
  assert.equal(page.shown.length,0,'mounting before session restoration must not show sign-in');
  assert.equal(page.loading.at(-1),true);
  page.release();await boot;
  assert.equal(page.shown.length,0);assert.equal(page.ctx.window.authUser.id,user.id);
  assert.equal(page.loading.at(-1),false);
});

test('refresh shows sign-in only after confirming there is no saved session',async()=>{
  const page=refreshingTab(null);
  const boot=page.ctx.authBoot();
  assert.equal(page.shown.length,0);assert.equal(page.loading.at(-1),true);
  page.release();await boot;
  assert.equal(page.shown.length,1);assert.equal(page.loading.at(-1),false);
  assert.equal(page.ctx.window.authUser,null);
});

test('opening cached pending edits cannot report that sync succeeded',async()=>{
  const statuses=[];let marked=0;
  const ctx=vm.createContext({window:{},localStorage:{getItem:()=>null},currentOrgId:'org',
    store:{_dirty:{notes:new Set(['pending'])}},getStoredOrgId:()=> 'org',setStoredOrgId(){},noteOrgChoicePersisted(){},
    bootstrapRemoteData:async()=>{},startRealtime(){},isEmptyDirty:dirty=>!Object.keys(dirty||{}).length,
    syncSetStatus:status=>statuses.push(status),syncMarkLastSync:()=>marked++});
  vm.runInContext(readFileSync(new URL('../js/auth.js',import.meta.url),'utf8'),ctx);
  await ctx.bootCloudWorkspace([{id:'org',name:'Workspace'}]);
  assert.deepEqual(statuses,[]);assert.equal(marked,0);
  ctx.store._dirty={};
  await ctx.bootCloudWorkspace([{id:'org',name:'Workspace'}]);
  assert.deepEqual(statuses,['synced']);assert.equal(marked,1);
});
