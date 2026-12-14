const prefix='bilingual:'+self.registration.scope+':'
const cache=prefix+'1'
self.oninstall=e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(['./','./index.html','./style.css','./app.js','./model.js','./mountain.jpg','./icon192.png','./icon512.png','./manifest.webmanifest'])))
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==cache).map(k=>caches.delete(k)))).then(()=>clients.claim()))
self.onfetch=e=>{if(e.request.method==='GET'&&e.request.url.startsWith(self.registration.scope))e.respondWith(caches.match(e.request,{ignoreSearch:true,cacheName:cache}).then(r=>r||fetch(e.request)))}
