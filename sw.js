const CACHE_NAME='leorneautomacao-v095-cache-v1';
const ASSETS=['./','./index.html','./styles.css','./app.js','./manifest.json','./icon-192.png','./icon-512.png'];

self.addEventListener('install',event=>{
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache=>{
      return cache.addAll(ASSETS);
    }).then(()=>{
      self.skipWaiting();
    })
  );
});

self.addEventListener('activate',event=>{
  event.waitUntil(
    caches.keys().then(keys=>{
      return Promise.all(keys.map(key=>{
        if(key!==CACHE_NAME){
          return caches.delete(key);
        }
      }));
    }).then(()=>{
      self.clients.claim();
    })
  );
});

self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET'){
    return;
  }

  event.respondWith(
    caches.match(event.request).then(cached=>{
      if(cached){
        return cached;
      }
      return fetch(event.request).then(response=>{
        if(!response||response.status!==200||response.type==='error'){
          return response;
        }
        const responseToCache=response.clone();
        caches.open(CACHE_NAME).then(cache=>{
          cache.put(event.request,responseToCache);
        });
        return response;
      }).catch(()=>{
        return caches.match('./index.html');
      });
    })
  );
});
