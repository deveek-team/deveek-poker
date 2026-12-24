import { networkInterfaces } from 'node:os'
process.env.HOST = '0.0.0.0'
process.env.PORT = process.env.PORT || '8080'
await import('../apps/server/dist/main.mjs')
console.log('同一局域网的设备可通过以下地址连接')
for (const addresses of Object.values(networkInterfaces())) {
  for (const a of addresses || []) {
    if (!a.internal && a.family === 'IPv4') console.log('http://' + a.address + ':' + process.env.PORT)
  }
}
