// GA Attendance: network-only application/data; only public branding icons are cached.
const CACHE='ga-attendance-public-brand-icons-v3';
const GA_PWA_RELEASE="202612311045";
const ICONS=['icon-192.png','icon-512.png','apple-touch-icon.png','icon-maskable-512.png'];
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('message',event=>{
 if(event.data?.type==='GA_ATTENDANCE_RELEASE'&&event.ports?.[0])event.ports[0].postMessage({release:GA_PWA_RELEASE});
});
async function gaManifest(request,scope){
 const response=await fetch(request,{cache:'no-store'});
 if(!response.ok)return response;
 try{
  const manifest=await response.clone().json(),cache=await caches.open(CACHE);
  const revision=await cache.match(new URL('./__ga-brand-revision.json',scope));
  if(!revision)return response;
  const {hash}=await revision.json();
  if(!/^[a-f0-9]{16}$/.test(hash||''))return response;
  const entries=await Promise.all(ICONS.map(name=>cache.match(new URL('./'+name+'?runtime='+hash,scope))));
  if(entries.some(entry=>!entry))return response;
  // Preserve the published app's identity and all other manifest fields.
  manifest.icons=manifest.icons.map(icon=>({...icon,src:'./'+new URL(icon.src,scope).pathname.split('/').pop()+'?runtime='+hash}));
  return new Response(JSON.stringify(manifest),{headers:{'Content-Type':'application/manifest+json','Cache-Control':'no-store'}});
 }catch(_){return response}
}
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url),scope=new URL(self.registration.scope);
 if(event.request.method!=='GET'||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
 const name=url.pathname.slice(scope.pathname.length);
 if(ICONS.includes(name)){
  event.respondWith((async()=>{
   if(/^[a-f0-9]{16}$/.test(url.searchParams.get('runtime')||'')){
    const cached=await (await caches.open(CACHE)).match(event.request);
    if(cached)return cached;
   }
   return fetch(event.request,{cache:'no-store'});
  })());return;
 }
 if(name==='manifest.webmanifest'){event.respondWith(gaManifest(event.request,scope));return}
 if(event.request.mode==='navigate'||name==='index.html'||/^ga-[a-z0-9._-]+\.js$/i.test(name))event.respondWith(fetch(event.request,{cache:'no-store'}));
});
