// Global Aviation Attendance: keep only the existing public branding icon cache.
const scope=new URL(self.registration.scope);
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
 const name=u.pathname.slice(scope.pathname.length);
 if(name==='icon-192.png'||name==='icon-512.png'){
  e.respondWith(caches.open('ga-public-brand-icons-v1').then(c=>c.match(e.request)).then(r=>r||fetch(e.request,{cache:'no-store'})));return;
 }
 if(e.request.mode==='navigate')e.respondWith(fetch(e.request,{cache:'no-store'}));
});
