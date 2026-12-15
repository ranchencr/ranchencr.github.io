// 当我在路上时 · offline cache
// shell: network first (so updates show), falls back to cache offline
// fonts/lib/map data: cache first; resized photos (images/s, m, l): cache first, capped
const V='v4',SHELL='shell-'+V,STATIC='static-'+V,IMG='img-'+V,MAXIMG=600;
self.addEventListener('install',e=>{e.waitUntil(caches.open(SHELL).then(c=>c.addAll(['./','index.html','manifest.webmanifest'])).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>!k.endsWith(V)).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
const trim=async()=>{const c=await caches.open(IMG),ks=await c.keys();for(let i=0;i<ks.length-MAXIMG;i++)await c.delete(ks[i])};
const cacheFirst=async(req,name,cap)=>{const c=await caches.open(name);const hit=await c.match(req);if(hit)return hit;const r=await fetch(req);if(r.ok){c.put(req,r.clone());if(cap)trim()}return r};
self.addEventListener('fetch',e=>{
  const req=e.request,u=new URL(req.url);
  if(req.method!=='GET'||u.origin!==location.origin)return;
  const p=u.pathname;
  if(req.mode==='navigate'||p.endsWith('/index.html')||p.endsWith('/')){
    e.respondWith(fetch(req).then(r=>{if(r.ok){const cp=r.clone();caches.open(SHELL).then(c=>c.put('index.html',cp))}return r}).catch(()=>caches.match('index.html')));return}
  if(/\/images\/(xs|s|m|l)\/[^/]+\.webp$/.test(p)){e.respondWith(cacheFirst(req,IMG,true));return}
  if(/\/(fonts|lib|icons)\/|world\.json$|manifest\.webmanifest$/.test(p)){e.respondWith(cacheFirst(req,STATIC));return}
});
