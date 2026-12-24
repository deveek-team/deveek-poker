// VERSION and FILES are injected by the production build.
const prefix = 'deveek-static-'
const key = prefix + VERSION
const paths = new Set(FILES)
const previousChunks = 'deveek-previous-chunks'
const isChunk = path => path.startsWith('/assets/') && path.endsWith('.js')
self.addEventListener('install', event => {
  event.waitUntil((async()=>{
    const cache = await caches.open(key)
    try {
      await cache.addAll(FILES.map(path => new Request(path, { cache:'reload' })))
      const index = await cache.match('/index.html')
      if (!(await index.text()).includes('data-build="' + VERSION + '"')) {
        throw new Error('Mismatched index.html and sw.js')
      }
    } catch (error) {
      await caches.delete(key)
      throw error
    }
    await self.skipWaiting()
  })())
})
self.addEventListener('message', event => {
  if (event.data === 'get-build') event.source.postMessage({ type:'build', version:VERSION })
})
self.addEventListener('activate', event => {
  event.waitUntil((async()=>{
    // A tab with an open dialog can still import the previous build's lazy chunks.
    await caches.delete(previousChunks)
    for (const name of await caches.keys()) {
      if (!name.startsWith(prefix) || name === key) continue
      const old = await caches.open(name)
      for (const request of await old.keys()) {
        const path = new URL(request.url).pathname
        if (isChunk(path) && !paths.has(path)) {
          const chunks = await caches.open(previousChunks)
          await chunks.put(request, await old.match(request))
        }
      }
      await caches.delete(name)
    }
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', event => {
  const {request}=event
  if(request.method!=='GET')return
  const url=new URL(request.url)
  if(url.origin!==self.location.origin)return
  const path=url.pathname==='/'?'/index.html':url.pathname
  if(!paths.has(path)){
    if(isChunk(path)){
      event.respondWith(caches.match(path, {cacheName:previousChunks}).then(cached => cached || fetch(request)))
    }
    return
  }
  event.respondWith((async()=>{
    const cached=await (await caches.open(key)).match(path)
    return cached||fetch(request)
  })())
})
