// GA Attendance: network-only application/data; cache only public brand images.
const CACHE='ga-public-brand-icons-v1';
const GA_PWA_RELEASE="202612281835";
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('message',event=>{
 if(event.data?.type==='GA_ATTENDANCE_RELEASE'&&event.ports?.[0])event.ports[0].postMessage({release:GA_PWA_RELEASE});
});
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url),scope=new URL(self.registration.scope);
  if(event.request.method!=='GET'||url.origin!==scope.origin)return;
  const icon=['icon-192.png','icon-512.png'].find(name=>url.pathname===new URL(name,scope).pathname);
  if(!icon){
    const name=url.pathname.startsWith(scope.pathname)?url.pathname.slice(scope.pathname.length):null;
    if(name!==null&&(event.request.mode==='navigate'||name==='index.html'||/^ga-[a-z0-9._-]+\.js$/i.test(name)||name==='manifest.webmanifest'))event.respondWith(fetch(event.request,{cache:'no-store'}));
    return;
  }
  event.respondWith((async()=>{
    const cached=await (await caches.open(CACHE)).match(new URL(icon,scope));
    return cached||fetch(event.request);
  })());
});
