/* Operate service worker — app-shell offline cache */
const VERSION = 'operate-0a9fc5ce43a3';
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
  "./styles.css?v=4218c97508f0",
  "./js/react-show.css?v=c39c0f45e5b5",
  "./js/vendor/supabase.js?v=41d8bb734a81",
  "./js/theme.js?v=b6b81898cbe4",
  "./js/supabase.js?v=b301d41ece37",
  "./js/tour-logistics-catalog.js?v=3ba6b2b60917",
  "./js/geo.js?v=324fa55e14a7",
  "./js/db-v2-state.js?v=5f3495cd3efd",
  "./js/state.js?v=7ba1814c47cc",
  "./js/currency.js?v=126e476a32df",
  "./js/db-v2-maps.js?v=c72d5e5659ba",
  "./js/db-v2-journeys.js?v=47ffc7cee03a",
  "./js/db-v2-repo.js?v=bc4142825d08",
  "./js/db-v2-hotels.js?v=3645817c4569",
  "./js/db-v2-compose.js?v=623ab17778b6",
  "./js/db-v2-load.js?v=f0c905f79fd3",
  "./js/db-v2-transaction.js?v=79bf1d3faeed",
  "./js/db-v2-push.js?v=6f43130cc98a",
  "./js/db.js?v=b1edda9b034b",
  "./js/sync.js?v=2cd4ada70ce0",
  "./js/auth.js?v=2f3dc46facbc",
  "./js/shows.js?v=f4de93963b42",
  "./js/trip.js?v=9796de4beef0",
  "./js/calendar.js?v=d87897be34b6",
  "./js/ideas.js?v=0659378d7d43",
  "./js/notes.js?v=1b61c16a5bdd",
  "./js/search.js?v=b3b021dab139",
  "./js/home-widgets.js?v=a941c5382c6b",
  "./js/app.js?v=a853329ad739",
  "./js/wrapped.js?v=025382c1361a",
  "./js/react-show.js?v=f16b0a9f8221",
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
