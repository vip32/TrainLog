'use strict';
// A separate namespace keeps other apps on this origin out of cache cleanup.
const scope=self.registration.scope;
const prefix='trainlog-shell:'+scope+':';
const cacheName=prefix+'v3';
const shell=[
 'index.html','manifest.webmanifest','pwa.js','app.js','sync.js','history.js','intervals.js','fitness.js',
 'analysis.js','insights.js','plan.js','seasons.js','planning.js',
 'style.css','insights.css','planning.css','peaks.svg','icon.svg',
 'icon-192.png','icon-512.png','maskable-512.png','apple-touch-icon.png'
].map(file=>new URL(file,scope).href);
const index=shell[0];

self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(cacheName);
  await cache.addAll(shell.map(url=>new Request(url,{cache:'reload',redirect:'error'})));
  await self.skipWaiting();
 })());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  for(const name of await caches.keys()){
   if(name.startsWith(prefix)&&name!==cacheName)await caches.delete(name);
  }
  await self.clients.claim();
 })());
});

self.addEventListener('fetch',event=>{
 const request=event.request;
 if(request.method!=='GET'||request.headers.has('Authorization'))return;
 const url=new URL(request.url);
 if(url.origin!==self.location.origin)return;
 // Serve all dashboard deep links from one static document. Never store query strings.
 url.search='';url.hash='';
 const key=url.href===scope?index:url.href;
 if(!shell.includes(key))return;
 if(request.url!==key&&!(request.mode==='navigate'&&key===index))return;
 event.respondWith((async()=>{
  // Prefer the deployed files, even when only a stylesheet or script changed.
  let response;
  try{response=await fetch(request)}
  catch(error){
   const cached=await caches.match(key,{cacheName});
   if(cached)return cached;
   throw error;
  }
  if(response.ok&&!response.redirected&&response.type==='basic'&&
     !response.headers.get('Cache-Control')?.includes('no-store')&&
     (request.url===key||request.url===scope)){
   const copy=response.clone();
   event.waitUntil(caches.open(cacheName).then(cache=>cache.put(key,copy)).catch(()=>{}));
  }
  return response;
 })());
});
