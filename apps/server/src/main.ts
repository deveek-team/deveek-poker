import { Server } from '@colyseus/core'
import { WebSocketTransport } from '@colyseus/ws-transport'
import express from 'express'
import { basename, resolve } from 'node:path'
import { archive } from './archive'
import { roomClass } from './room'
import { LoginSchema, SessionProfileSchema, SessionSchema } from '@deveek/protocol'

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
      const saved = await storage.avatar(name, joker)
      if (!saved) return void res.sendStatus(204)
      res.json({ name, joker: saved })
    })
    app.post('/identity/logout', async (req, res) => {
      const input = SessionSchema.safeParse(req.body)
      if (!input.success) return void res.sendStatus(400)
      await storage.logout(input.data)
      res.sendStatus(204)
    })
    app.use(express.static(resolve('apps/client/dist'), {
      setHeaders(res, path) {
        if (['index.html', 'sw.js', 'version.json'].includes(basename(path))) res.setHeader('Cache-Control', 'no-store')
      },
    }))
  },
})
server.define('poker', roomClass(storage))
server.onShutdown(() => storage.close())
const port = Number(process.env.PORT || 2567)
const host = process.env.HOST || '127.0.0.1'
await server.listen(port, host)
console.log('Lulu Poker · http://' + host + ':' + port)
