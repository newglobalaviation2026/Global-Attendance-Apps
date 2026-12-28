// Global Aviation Attendance PWA: network-first app shell, preserve installed identity and branding.
const GA_PWA_RELEASE="202612281810";
const scope=new URL(self.registration.scope);
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('message',e=>{
 if(e.data?.type==='GA_ATTENDANCE_RELEASE'&&e.ports?.[0])e.ports[0].postMessage({release:GA_PWA_RELEASE});
});
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
 const name=u.pathname.slice(scope.pathname.length);
 if(name==='icon-192.png'||name==='icon-512.png'){
  e.respondWith(caches.open('ga-public-brand-icons-v1').then(c=>c.match(e.request)).then(r=>r||fetch(e.request,{cache:'no-store'})));return;
 }
 // No private responses are ever cached. Only the Attendance shell is refreshed.
 if(e.request.mode==='navigate'||name==='index.html'||/^ga-[a-z0-9._-]+\.js$/i.test(name)||name==='manifest.webmanifest'){
  e.respondWith(fetch(e.request,{cache:'no-store'}));
 }
});
