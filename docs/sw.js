// GA Attendance: network-only application/data; cache only versioned public branding images.
const CACHE='ga-attendance-public-brand-icons-v2';
const GA_PWA_RELEASE="202612281850";
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('message',event=>{
 if(event.data?.type==='GA_ATTENDANCE_RELEASE'&&event.ports?.[0])event.ports[0].postMessage({release:GA_PWA_RELEASE});
});
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url),scope=new URL(self.registration.scope);
 if(event.request.method!=='GET'||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
 const name=url.pathname.slice(scope.pathname.length),icons=['icon-192.png','icon-512.png','apple-touch-icon.png','icon-maskable-512.png'];
 if(icons.includes(name)){
  // Fixed manifest URLs always fetch actual published PNGs; old client caches cannot override them.
  event.respondWith((async()=>{
   if(/^[a-f0-9]{16}$/.test(url.searchParams.get('runtime')||'')){
    const cached=await (await caches.open(CACHE)).match(event.request);
    if(cached)return cached;
   }
   return fetch(event.request,{cache:'no-store'});
  })());return;
 }
 if(event.request.mode==='navigate'||name==='index.html'||/^ga-[a-z0-9._-]+\.js$/i.test(name)||name==='manifest.webmanifest')event.respondWith(fetch(event.request,{cache:'no-store'}));
});
