const prefix='bilingual:'+self.registration.scope+':'
const cache=prefix+'12'
self.oninstall=e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(['./','./covers.jpg','./index.html','./style.css','./app.js','./model.js','./lesson.js','./glossary.js','./sync.js','./icons.js','./icon32.png','./icon180.png','./icon192.png?v=12','./icon512.png?v=12','./manifest.webmanifest'].map(url=>new Request(url,{cache:'reload'})))).then(()=>self.skipWaiting()))
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==cache).map(k=>caches.delete(k)))).then(()=>clients.claim()))
self.onfetch=e=>{if(e.request.method==='GET'&&e.request.url.startsWith(self.registration.scope))e.respondWith(caches.match(e.request,{ignoreSearch:true,cacheName:cache}).then(r=>r||fetch(e.request)))}
