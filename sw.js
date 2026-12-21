const CACHE = "cbt-study-shell-v4";
const SHELL = ["./","./index.html","./styles.css","./app.js","./manifest.webmanifest","./icon-192.png","./icon-512.png","./data/catalog.json"];
async function cacheFigure(cache, path) {
  if(await cache.match(path))return;
  for(let attempt=0;attempt<3;attempt++){
    try {
      await cache.add(path);
      return;
    } catch(error) {
      if(attempt===2)console.warn("도해 캐시 대기",path,error);
    }
  }
}
self.addEventListener("install",event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await cache.addAll(SHELL);
  const response=await cache.match("./data/catalog.json");
  const catalog=await response.json();
  const figures=[...new Set(catalog.exams.flatMap(exam=>exam.lessons.flatMap(lesson=>(lesson.visuals||[]).map(figure=>figure.src))))];
  // Limit simultaneous requests. The shell remains usable if a figure's
  // connection fails, and the fetch handler will cache it when opened online.
  for(let offset=0;offset<figures.length;offset+=8){
    await Promise.all(figures.slice(offset,offset+8).map(path=>cacheFigure(cache,path)));
  }
  await self.skipWaiting();
})()));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("cbt-study-shell-")&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{
  if(event.request.method!=="GET"||new URL(event.request.url).origin!==self.location.origin)return;
  // Network first keeps a newly generated question bank and app shell current.
  event.respondWith(fetch(event.request).then(response=>{
    if(response.ok){const copy=response.clone();event.waitUntil(caches.open(CACHE).then(cache=>cache.put(event.request,copy)));}
    return response;
  }).catch(async()=>{
    const cached=await caches.match(event.request);
    if(cached)return cached;
    if(event.request.mode==="navigate")return caches.match("./index.html");
    return new Response("오프라인 자료 없음",{status:503});
  }));
});
