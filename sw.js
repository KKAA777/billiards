// Cache-first app shell. This stable cache changes only during initial installation or explicit refresh.
const SCOPE=new URL(self.registration.scope);
const KEY='billiards-offline-v4-'+SCOPE.pathname;
const ASSETS=['./index.html','./fenli.html','./chiku.html','./lab.html','./fenli-physics.js','./tasks/fenli.json','./tasks/chiku.json','./fandai.html','./tasks/fandai.json','./jiasai.html','./tasks/jiasai.json','./manifest.webmanifest','./icon.svg','./icon-192.png','./icon-512.png'];
const absolute=p=>new URL(p,SCOPE).href;
let refreshing=null;
function refresh(){
 if(!refreshing){
  // Cache.addAll is an atomic batch: a failed download leaves the previous complete cache intact.
  refreshing=caches.open(KEY).then(c=>c.addAll(ASSETS.map(p=>new Request(absolute(p),{cache:'reload'})))).finally(()=>{refreshing=null});
 }
 return refreshing;
}
self.addEventListener('install',e=>{e.waitUntil(refresh().then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{
 e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==KEY&&k.endsWith('-'+SCOPE.pathname)&&(k.startsWith('billiards-physics-')||k.startsWith('billiards-offline-'))).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('message',e=>{
 if(e.data?.type!=='REFRESH_BILLIARDS'||!e.ports?.[0])return;
 const port=e.ports[0];
 e.waitUntil(refresh().then(()=>port.postMessage({ok:true})).catch(()=>port.postMessage({ok:false})));
});
self.addEventListener('fetch',e=>{
 const req=e.request,url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==SCOPE.origin||!url.pathname.startsWith(SCOPE.pathname))return;
 // Navigation serves the page that was asked for (the scope root means index.html); the query string is ignored.
 const key=req.mode==='navigate'?(url.pathname.endsWith('/')?absolute('./index.html'):url.origin+url.pathname):url.href;
 // The cache-first path never calls fetch when the requested app asset is already cached.
 e.respondWith(caches.open(KEY).then(c=>c.match(key)).then(hit=>hit||fetch(req)));
});
