// GA Attendance: network-only application/data; cache only public brand images.
const CACHE='ga-public-brand-icons-v1';
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url),scope=new URL(self.registration.scope);
  if(event.request.method!=='GET'||url.origin!==scope.origin)return;
  const icon=['icon-192.png','icon-512.png'].find(name=>url.pathname===new URL(name,scope).pathname);
  if(!icon){
    if(event.request.mode==='navigate'&&url.pathname.startsWith(scope.pathname))event.respondWith(fetch(event.request,{cache:'no-store'}));
    return;
  }
  event.respondWith((async()=>{
    const cached=await (await caches.open(CACHE)).match(new URL(icon,scope));
    return cached||fetch(event.request);
  })());
});
