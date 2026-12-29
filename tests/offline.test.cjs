'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const origin='https://example.test',scope=origin+'/billiards/',base=path.resolve(__dirname,'..'),cacheMap=new Map(),listeners=new Map();
let offline=false,fetchCount=0,release=1,failAsset='';
const toURL=x=>new URL(typeof x==='string'?x:x.url,scope).href;
async function fetcher(x){
 fetchCount++;if(offline)throw Error('offline');
 const url=toURL(x),rel=url.slice(scope.length)||'index.html';
 if(failAsset&&rel===failAsset)throw Error('interrupted download');
 const p=path.join(base,rel);if(!fs.existsSync(p)||!fs.statSync(p).isFile())return new Response('not found',{status:404});
 return new Response(rel==='index.html'?fs.readFileSync(p,'utf8')+'<!-- release '+release+' -->':fs.readFileSync(p),{status:200});
}
const caches={keys:async()=>[...cacheMap.keys()],delete:async k=>cacheMap.delete(k),open:async k=>{
 if(!cacheMap.has(k))cacheMap.set(k,new Map());const map=cacheMap.get(k);
 return {addAll:async urls=>{const batch=await Promise.all(urls.map(async u=>{const res=await fetcher(u);if(!res.ok)throw Error('missing '+u);return[toURL(u),res.clone()]}));for(const [u,r] of batch)map.set(u,r);},match:async u=>map.get(toURL(u))?.clone(),put:async(u,r)=>map.set(toURL(u),r.clone())};
}};
const self={registration:{scope},skipWaiting:async()=>{},clients:{claim:async()=>{}},addEventListener:(name,fn)=>listeners.set(name,fn)};
vm.runInNewContext(fs.readFileSync(path.join(base,'sw.js'),'utf8'),{self,caches,fetch:fetcher,URL,Request,Promise});
async function dispatch(kind,request){let action;listeners.get(kind)({request,waitUntil:p=>action=p,respondWith:p=>action=p});return await action;}
async function update(){let result,action;listeners.get('message')({data:{type:'REFRESH_BILLIARDS'},ports:[{postMessage:r=>result=r}],waitUntil:p=>action=p});await action;return result.ok;}
const page=()=>dispatch('fetch',{url:scope,mode:'navigate',method:'GET'});
(async()=>{
 await dispatch('install');await dispatch('activate');assert.equal(cacheMap.size,1);
 const count=fetchCount;let app=await page();assert(app.ok);const html=await app.text();assert(html.includes('<title>Billiards</title>')&&html.includes('./fenli.html')&&html.includes('./lab.html?m=spin')&&html.includes('release 1'),'scope root must serve the menu');
 assert.equal(fetchCount,count,'online launch must not fetch app files');
 offline=true;assert((await (await page()).text()).includes('release 1'));
 const fen=await dispatch('fetch',{url:scope+'fenli.html?v=9',mode:'navigate',method:'GET'});assert((await fen.text()).includes('分离角练习'),'separation-angle page must be served offline');
 const lab=await dispatch('fetch',{url:scope+'lab.html?m=spin',mode:'navigate',method:'GET'});assert((await lab.text()).includes('globalThis.Physics'),'old lab page must be served offline');
 for(const asset of ['fenli-physics.js','manifest.webmanifest','icon.svg','icon-192.png','icon-512.png']){const res=await dispatch('fetch',{url:scope+asset,mode:'no-cors',method:'GET'});assert(res.ok);}
 assert.equal(fetchCount,count,'offline launch reads complete cache without network');
 assert.equal(await update(),false);assert((await (await page()).text()).includes('release 1'));
 offline=false;release=2;failAsset='icon-192.png';assert.equal(await update(),false);assert((await (await page()).text()).includes('release 1'),'partial refresh must retain old cache');
 failAsset='';assert.equal(await update(),true);assert((await (await page()).text()).includes('release 2'));
 offline=true;assert((await (await page()).text()).includes('release 2'));
 assert.equal(await dispatch('fetch',{url:origin+'/other-app/',mode:'navigate',method:'GET'}),undefined);
 console.log('Offline regression PASS: zero fetches for cached navigation, scope isolation, explicit refresh, failed refresh preserves old release, offline launch after successful update.');
})().catch(err=>{console.error(err);process.exit(1)});
