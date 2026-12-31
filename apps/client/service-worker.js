// VERSION, FILES and MANIFEST are injected by the production build.
const prefix = 'deveek-static-'
const key = prefix + VERSION
const paths = new Set(FILES)
const previousChunks = 'deveek-previous-chunks'
const manifestCache = 'deveek-manifest'
const isChunk = path => path.startsWith('/assets/') && path.endsWith('.js')

async function findReusableCache() {
  const names = await caches.keys()
  const oldName = names.find(name => name.startsWith(prefix) && name !== key)
  if (!oldName) return null
  const store = await caches.open(manifestCache)
  const record = await store.match('/' + oldName)
  if (!record) return null
  try {
    const oldManifest = await record.json()
    return { cache: await caches.open(oldName), manifest: oldManifest }
  } catch {
    return null
  }
}

self.addEventListener('install', event => {
  event.waitUntil((async()=>{
    const cache = await caches.open(key)
    try {
      // Validate index.html first so a mismatched replica fails fast without pulling assets.
      const indexReq = new Request('/index.html', { cache: 'reload' })
      const indexRes = await fetch(indexReq)
      if (!indexRes.ok) throw new Error('Failed to fetch /index.html')
      const indexText = await indexRes.clone().text()
      if (!indexText.includes('data-build="' + VERSION + '"')) {
        throw new Error('Mismatched index.html and sw.js')
      }
      await cache.put('/index.html', indexRes)

      const reusable = await findReusableCache()
      const toFetch = []
      for (const path of FILES) {
        if (path === '/index.html') continue
        if (reusable && reusable.manifest[path] && reusable.manifest[path] === MANIFEST[path]) {
          const hit = await reusable.cache.match(path)
          if (hit) {
            await cache.put(path, hit)
            continue
          }
        }
        // On updates, bypass HTTP cache for files whose hash changed; on first install reuse HTTP cache.
        const mode = reusable && reusable.manifest[path] !== MANIFEST[path] ? 'reload' : 'default'
        toFetch.push([path, mode])
      }

      // Throttle parallel fetches so SW install does not starve active game traffic.
      let cursor = 0
      const workers = Array.from({ length: Math.min(2, toFetch.length) }, async () => {
        while (cursor < toFetch.length) {
          const [path, mode] = toFetch[cursor++]
          const res = await fetch(new Request(path, { cache: mode }))
          if (!res.ok) throw new Error('Failed to precache ' + path)
          await cache.put(path, res)
        }
      })
      await Promise.all(workers)

      const store = await caches.open(manifestCache)
      await store.put('/' + key, new Response(JSON.stringify(MANIFEST), {
        headers: { 'content-type': 'application/json' },
      }))
    } catch (error) {
      await caches.delete(key)
      throw error
    }
    await self.skipWaiting()
  })())
})
// Repair only this build. A failed fetch must never evict a working offline copy.
async function matchesBuild(path, response) {
  if (!response?.ok) return false
  let bytes
  if (path === '/index.html') {
    const html = await response.text()
    const marker = 'data-build="' + VERSION + '"'
    if (!html.includes(marker)) return false
    // The manifest hashes the HTML before the build marker is injected.
    bytes = new TextEncoder().encode(html.replace(marker, 'data-build="dev"'))
  } else {
    bytes = await response.arrayBuffer()
  }
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(digest.slice(0, 6), byte => byte.toString(16).padStart(2, '0')).join('') === MANIFEST[path]
}

async function repairCache() {
  const cache = await caches.open(key)
  for (const path of FILES) {
    if (await matchesBuild(path, await cache.match(path))) continue
    const response = await fetch(path, { cache: 'reload', signal: AbortSignal.timeout(15000) })
    if (!await matchesBuild(path, response.clone())) throw new Error('Invalid asset ' + path)
    await cache.put(path, response)
  }
}

self.addEventListener('message', event => {
  if (event.data === 'get-build') event.source.postMessage({ type:'build', version:VERSION })
  if (event.data?.type === 'repair' && event.data.version === VERSION && event.ports[0]) {
    const reply = ok => event.ports[0].postMessage(ok)
    event.waitUntil(repairCache().then(() => reply(true), () => reply(false)))
  }
})
self.addEventListener('activate', event => {
  event.waitUntil((async()=>{
    // A tab with an open dialog can still import the previous build's lazy chunks.
    await caches.delete(previousChunks)
    const store = await caches.open(manifestCache)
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
      await store.delete('/' + name)
    }
    await self.clients.claim()
  })())
})
async function navigateIndex(request) {
  const cached = await (await caches.open(key)).match('/index.html')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 1200)
  try {
    const response = await fetch(request.url, {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: controller.signal,
    })
    clearTimeout(timer)
    if (response.ok) {
      const html = await response.clone().text()
      if (html.includes('data-build="')) return response
    }
  } catch {
    clearTimeout(timer)
  }
  return cached || fetch(request)
}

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
  if(path==='/index.html' && request.mode==='navigate'){
    event.respondWith(navigateIndex(request))
    return
  }
  event.respondWith((async()=>{
    const cached=await (await caches.open(key)).match(path)
    return cached||fetch(request)
  })())
})
