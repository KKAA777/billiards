'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const origin='https://example.test',scope=origin+'/billiards/',base=path.resolve(__dirname,'..'),cacheMap=new Map(),listeners=new Map();
let offline=false;
const toURL=x=>new URL(typeof x==='string'?x:x.url,scope).href;
async function fetcher(x){if(offline)throw Error('offline');let url=toURL(x);let rel=url.slice(scope.length)||'index.html';if(!rel)return new Response('not found',{status:404});let p=path.join(base,rel);if(!fs.existsSync(p)||!fs.statSync(p).isFile())return new Response('not found',{status:404});return new Response(fs.readFileSync(p),{status:200});}
const caches={keys:async()=>[...cacheMap.keys()],delete:async k=>cacheMap.delete(k),open:async k=>{
 if(!cacheMap.has(k))cacheMap.set(k,new Map());const map=cacheMap.get(k);
 return {addAll:async urls=>{for(const u of urls){const res=await fetcher(u);if(!res.ok)throw Error('missing asset '+u);map.set(toURL(u),res.clone())}},match:async u=>map.get(toURL(u))?.clone(),put:async(u,r)=>map.set(toURL(u),r.clone())};
}};
const self={registration:{scope},skipWaiting:async()=>{},clients:{claim:async()=>{}},addEventListener:(name,fn)=>listeners.set(name,fn)};
vm.runInNewContext(fs.readFileSync(path.join(base,'sw.js'),'utf8'),{self,caches,fetch:fetcher,URL,Promise});
async function dispatch(kind,request){let action;listeners.get(kind)({request,waitUntil:p=>action=p,respondWith:p=>action=p});return await action;}
(async()=>{await dispatch('install');await dispatch('activate');assert.equal(cacheMap.size,1);
 offline=true;
 let app=await dispatch('fetch',{url:scope,mode:'navigate',method:'GET'});assert(app.ok);
 const html=await app.text();assert(html.includes('<title>Billiards</title>')&&html.includes('globalThis.Physics'));
 for(const asset of ['manifest.webmanifest','icon.svg','icon-192.png','icon-512.png']){const res=await dispatch('fetch',{url:scope+asset,mode:'no-cors',method:'GET'});assert(res.ok);}
 assert.equal(await dispatch('fetch',{url:origin+'/other-app/',mode:'navigate',method:'GET'}),undefined);
 console.log('Offline cache regression: install, offline navigation, manifest/icons, scope isolation PASS.');
})().catch(err=>{console.error(err);process.exit(1)});
