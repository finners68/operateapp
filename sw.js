/* Operate service worker — app-shell offline cache */
const VERSION = 'operate-ed2647de5d01';
const SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./fonts/inter-latin.woff2",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./assets/operate-wordmark1.png",
  "./assets/operate-wordmark.png",
  "./js/config.js",
  "./styles.css?v=f1f5f6ad84b0",
  "./js/react-show.css?v=c12c3ef3cc52",
  "./js/vendor/supabase.js?v=41d8bb734a81",
  "./js/theme.js?v=b6b81898cbe4",
  "./js/supabase.js?v=82c0a5bb031f",
  "./js/tour-logistics-catalog.js?v=3ba6b2b60917",
  "./js/geo.js?v=50d7545c4cab",
  "./js/db-v2-state.js?v=cadff1375218",
  "./js/state.js?v=03fb617f0b0d",
  "./js/currency.js?v=126e476a32df",
  "./js/db-v2-maps.js?v=fc92b638ae3e",
  "./js/db-v2-journeys.js?v=bb2f38ed74d9",
  "./js/db-v2-repo.js?v=8f6502ca8bb9",
  "./js/db-v2-compose.js?v=0de43d9fa25f",
  "./js/db-v2-load.js?v=fce819955ded",
  "./js/db-v2-push.js?v=0858c84ab292",
  "./js/db.js?v=ef8e8604e9c1",
  "./js/sync.js?v=2fa1c5966bf3",
  "./js/auth.js?v=02ec7d630f81",
  "./js/shows.js?v=a07e28fc59fe",
  "./js/trip.js?v=2a594ed96a08",
  "./js/calendar.js?v=2d6c8e2dc509",
  "./js/ideas.js?v=3e0832db746d",
  "./js/notes.js?v=1b61c16a5bdd",
  "./js/search.js?v=b3b021dab139",
  "./js/home-widgets.js?v=56393168d0f4",
  "./js/app.js?v=afd0a8644d19",
  "./js/wrapped.js?v=5cc2dfcc69f9",
  "./js/react-show.js?v=b6cf2ebe0ec6",
  "./js/pwa.js?v=a8a6f158fe54"
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION).then(async (c) => {
      await Promise.all(SHELL.map((url) => c.add(url)));
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== VERSION && k.startsWith('operate-')).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Tapping a reminder notification focuses (or opens) the app and jumps to the show.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const showId = e.notification.data && e.notification.data.showId;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cl) => {
      for (const c of cl) {
        if ('focus' in c) { c.focus(); if (showId && c.postMessage) c.postMessage({ type: 'reminder-open', showId }); return; }
      }
      if (self.clients.openWindow) return self.clients.openWindow('./');
    })
  );
});

function unavailable(){ return new Response('Offline — reopen a previously loaded page.', {status:503,headers:{'Content-Type':'text/plain'}}); }

async function fetchAndCache(cache,request,key=request){
  const response=await fetch(request);
  if(response.ok) await cache.put(key,response.clone());
  return response;
}

async function networkFirst(request,key=request){
  const cache=await caches.open(VERSION);
  const cached=await cache.match(key);
  try{
    const response=await fetchAndCache(cache,request,key);
    return response.ok ? response : (cached || response);
  }catch(_){ return cached || unavailable(); }
}

async function navigateQuickly(request,event){
  const cache=await caches.open(VERSION);
  const cached=await cache.match('./index.html');
  const network=fetchAndCache(cache,request,'./index.html').catch(()=>null);
  event.waitUntil(network.then(()=>{}));
  if(!cached) return (await network) || unavailable();
  let timer;
  try{
    return await Promise.race([
      network.then(response=>response?.ok ? response : cached),
      new Promise(resolve=>{ timer=setTimeout(()=>resolve(cached),1500); })
    ]);
  }finally{ clearTimeout(timer); }
}

self.addEventListener('fetch',(event)=>{
  const request=event.request;
  if(request.method!=='GET') return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin) return;
  if(request.mode==='navigate'){
    event.respondWith(navigateQuickly(request,event));
    return;
  }
  // Runtime config must stay fresh even when only deployment settings change.
  if(url.pathname.endsWith('/js/config.js') || url.pathname.endsWith('/sw.js')){
    event.respondWith(networkFirst(request));
    return;
  }
  if(/\.(?:css|js)$/.test(url.pathname)){
    // Build-time content hashes make cache-first safe across deployments:
    // a changed file has a different URL, including when an older worker runs.
    const hashed=/^[a-f0-9]{12}$/.test(url.searchParams.get('v') || '');
    if(!hashed){ event.respondWith(networkFirst(request)); return; }
  }
  event.respondWith((async()=>{
    const cache=await caches.open(VERSION);
    const hit=await cache.match(request);
    if(hit) return hit;
    try{ return await fetchAndCache(cache,request); }
    catch(_){ return unavailable(); }
  })());
});
