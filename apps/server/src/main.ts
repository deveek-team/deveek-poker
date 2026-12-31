import { Server } from '@colyseus/core'
import { WebSocketTransport } from '@colyseus/ws-transport'
import express from 'express'
import { readFileSync, statSync } from 'node:fs'
import { basename, extname, resolve, sep } from 'node:path'
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'node:zlib'
import { archive } from './archive'
import { roomClass } from './room'
import { restoreRooms } from './recovery'
import { logFailure } from './diagnostics'
import { LoginSchema, SessionProfileSchema, SessionSchema } from '@deveek/protocol'

// Observe fatal errors before Colyseus shuts down, without changing exit behavior.
process.on('uncaughtExceptionMonitor', (error, origin) => logFailure(origin, error))

const distRoot = resolve('apps/client/dist')
const noStoreFiles = new Set(['index.html', 'sw.js', 'version.json'])
const compressibleTypes: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
}

interface CompressedAsset {
  mtimeMs: number
  size: number
  br: Buffer
  gzip: Buffer
  etag: string
}
const compressedCache = new Map<string, CompressedAsset>()

function getCompressed(filePath: string): CompressedAsset | undefined {
  try {
    const stat = statSync(filePath)
    if (!stat.isFile() || stat.size < 512) return undefined
    const cached = compressedCache.get(filePath)
    if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) return cached
    const raw = readFileSync(filePath)
    const entry: CompressedAsset = {
      mtimeMs: stat.mtimeMs,
      size: stat.size,
      br: brotliCompressSync(raw, {
        params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 5 },
      }),
      gzip: gzipSync(raw, { level: 6 }),
      etag: `W/"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}"`,
    }
    compressedCache.set(filePath, entry)
    return entry
  } catch {
    return undefined
  }
}

const storage = await archive()
const server = new Server({
  greet: false,
  transport: new WebSocketTransport({ maxPayload: 16 * 1024 }),
  express(app) {
    app.disable('x-powered-by')
    app.get('/health', (_req, res) => {
      res.header('Access-Control-Allow-Origin', '*').json({ ok: true, game: 'deveek-poker' })
    })
    app.get('/leaderboard', async (_req, res) => {
      res.header('Access-Control-Allow-Origin', '*').header('Cache-Control', 'no-store').json(await storage.rankings())
    })
    let pending = 0
    app.use('/identity', (_req, res, next) => {
      res.header('Access-Control-Allow-Origin', '*').header('Cache-Control', 'no-store')
      next()
    }, express.json({ type: ['text/plain', 'application/json'], limit: '2kb' }))
    app.post('/identity', async (req, res) => {
      const input = LoginSchema.safeParse(req.body)
      if (!input.success) return void res.sendStatus(400)
      if (pending >= 64) return void res.sendStatus(429)
      pending++
      try {
        const result = await storage.login(input.data)
        if (result === 'legacy') return void res.sendStatus(409)
        if (result === 'invalid') return void res.sendStatus(401)
        res.json(result)
      } finally {
        pending--
      }
    })
    app.post('/identity/session', async (req, res) => {
      const input = SessionProfileSchema.safeParse(req.body)
      if (!input.success) return void res.sendStatus(400)
      if (!await storage.verify(input.data)) return void res.sendStatus(401)
      const { name, joker } = input.data
      const state = await storage.accountState(name, joker)
      res.json({ name, ...(state.joker ? { joker: state.joker } : {}), isTest: state.isTest })
    })
    app.post('/identity/logout', async (req, res) => {
      const input = SessionSchema.safeParse(req.body)
      if (!input.success) return void res.sendStatus(400)
      await storage.logout(input.data)
      res.sendStatus(204)
    })
    app.use((req, res, next) => {
      if ((req.method !== 'GET' && req.method !== 'HEAD') || req.headers.range) return next()
      const accept = String(req.headers['accept-encoding'] ?? '')
      const encoding = accept.includes('br') ? 'br' : accept.includes('gzip') ? 'gzip' : undefined
      if (!encoding) return next()
      let pathname: string
      try {
        pathname = decodeURIComponent(req.path)
      } catch {
        return next()
      }
      if (pathname === '/') pathname = '/index.html'
      const contentType = compressibleTypes[extname(pathname)]
      if (!contentType) return next()
      const fullPath = resolve(distRoot, '.' + pathname)
      if (!fullPath.startsWith(distRoot + sep)) return next()
      const asset = getCompressed(fullPath)
      if (!asset) return next()
      const file = basename(fullPath)
      res.setHeader('Content-Type', contentType)
      res.setHeader('Vary', 'Accept-Encoding')
      if (noStoreFiles.has(file)) {
        res.setHeader('Cache-Control', 'no-store')
      } else if (pathname.startsWith('/assets/')) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
        res.setHeader('ETag', asset.etag)
        if (req.headers['if-none-match'] === asset.etag) return void res.sendStatus(304)
      } else {
        res.setHeader('Cache-Control', 'public, max-age=300')
        res.setHeader('ETag', asset.etag)
        if (req.headers['if-none-match'] === asset.etag) return void res.sendStatus(304)
      }
      const body = encoding === 'br' ? asset.br : asset.gzip
      res.setHeader('Content-Encoding', encoding)
      res.setHeader('Content-Length', String(body.length))
      if (req.method === 'HEAD') res.end()
      else res.end(body)
    })
    app.use(express.static(distRoot, {
      setHeaders(res, path) {
        const file = basename(path)
        if (noStoreFiles.has(file)) {
          res.setHeader('Cache-Control', 'no-store')
        } else if (path.startsWith(distRoot + sep + 'assets' + sep)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
        } else if (path.startsWith(distRoot + sep + 'fonts' + sep)) {
          res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=2592000')
        } else if (path.startsWith(distRoot + sep + 'sounds' + sep) || path.startsWith(distRoot + sep + 'art' + sep)) {
          res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800')
        } else {
          res.setHeader('Cache-Control', 'public, max-age=300')
        }
      },
    }))
  },
})
server.define('poker', roomClass(storage))
server.onShutdown(() => storage.close())
// Register saved codes before accepting new creations or join-by-id requests.
await restoreRooms(storage)
const port = Number(process.env.PORT || 2567)
const host = process.env.HOST || '127.0.0.1'
await server.listen(port, host)
console.log('Lulu Poker · http://' + host + ':' + port)
