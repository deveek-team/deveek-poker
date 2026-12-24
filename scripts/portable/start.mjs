import { fileURLToPath } from 'node:url'
import { networkInterfaces } from 'node:os'
if (parseInt(process.versions.node, 10) < 24) throw new Error('Lulu Poker 需要 Node.js 24 或更新版本')
process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const lan = process.argv.includes('--lan')
const port = process.env.PORT || '8080'
process.env.PORT = port
process.env.HOST = lan ? '0.0.0.0' : '127.0.0.1'
await import('./server.mjs')
console.log('本机试玩 http://127.0.0.1:' + port)
if (lan) {
  for (const addresses of Object.values(networkInterfaces())) {
    for (const a of addresses || [])
      if (!a.internal && a.family === 'IPv4') console.log('局域网 http://' + a.address + ':' + port)
  }
}
