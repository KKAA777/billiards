// Scope-specific cache prevents interference with other applications on the same GitHub Pages origin.
const VERSION='billiards-physics-v1.0.0', KEY=VERSION+'-'+new URL(self.registration.scope).pathname;
const ASSETS=['./','./index.html','./manifest.webmanifest','./icon.svg','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(KEY).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('billiards-physics-')&&k.endsWith('-'+new URL(self.registration.scope).pathname)&&k!==KEY).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
 const req=e.request,url=new URL(req.url),scope=new URL(self.registration.scope);if(req.method!=='GET'||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
 if(req.mode==='navigate'){e.respondWith(fetch(req).then(res=>{if(res.ok){const clone=res.clone();caches.open(KEY).then(c=>c.put('./index.html',clone));}return res;}).catch(()=>caches.open(KEY).then(c=>c.match('./index.html'))));return;}
 e.respondWith(caches.open(KEY).then(c=>c.match(req)).then(hit=>hit||fetch(req).then(res=>{if(res.ok){const clone=res.clone();caches.open(KEY).then(c=>c.put(req,clone));}return res;})));
});
