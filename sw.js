// B° R18: network-first HTML, versioned offline cache, no stale R11 fallback.
const C='b-economic-r18';
const A=['./','./index.html','./design-lab.html','./signature-lab.html','./manifest.webmanifest','./icon.svg','./market-data.json'];
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(C);await c.addAll(A.map(p=>new Request(new URL(p,self.registration.scope),{cache:'reload'})));await self.skipWaiting()})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('b-economic-')&&k!==C)await caches.delete(k);await self.clients.claim()})()));
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==self.location.origin||!u.href.startsWith(self.registration.scope))return;
if(r.mode==='navigate'){e.respondWith((async()=>{const c=await caches.open(C);try{const response=await fetch(r,{cache:'no-store'});if(response.ok){const key=u.origin+u.pathname;await c.put(key,response.clone()).catch(()=>{})}return response}catch(err){return (await c.match(u.origin+u.pathname))||Response.error()}})());return}
e.respondWith(fetch(r).catch(async()=> (await (await caches.open(C)).match(r))||Response.error()))});