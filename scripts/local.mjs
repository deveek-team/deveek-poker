import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, openSync, closeSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { resolve } from 'node:path'

// Keep the foreground 'pnpm dev' workflow available on every platform.
if (process.platform === 'win32') throw new Error('Windows 请使用 pnpm dev')
const action = process.argv[2] ?? 'start'
if (!['start', 'stop', 'restart'].includes(action) || process.argv.length > 3) {
  throw new Error('用法：pnpm local [start|stop|restart]')
}
const folder = resolve('.local')
mkdirSync(folder, { recursive: true })
const state = resolve(folder, 'dev.pid')
const log = resolve(folder, 'dev.log')
const url = 'http://localhost:5173/'

function query(command, args) {
  const { error, status, stdout, stderr } = spawnSync(command, args, { encoding: 'utf8' })
  if (error) throw error
  // Both ps and lsof exit with 1 when nothing matches.
  if (status !== 0 && !(status === 1 && !stderr)) throw new Error(stderr || command + ' 执行失败')
  return stdout.trim()
}

function listeners() {
  const result = query('lsof', ['-nP', '-t', '-iTCP:5173,2567', '-sTCP:LISTEN'])
  return result ? result.split(/\s+/).map(Number) : []
}

function commandAt(pid, dir) {
  if (!Number.isSafeInteger(pid) || pid <= 1) return ''
  const cwd = query('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'])
  if (!cwd.split('\n').includes('n' + resolve(dir))) return ''
  return query('ps', ['-ww', '-p', String(pid), '-o', 'command='])
}

function terminate(pid) {
  try {
    process.kill(pid, 'SIGTERM')
  } catch (error) {
    if (error.code !== 'ESRCH') throw error
  }
}

async function stop() {
  const pid = existsSync(state) ? Number(readFileSync(state, 'utf8')) : 0
  const targets = new Set()
  if (/\bpnpm(?:\.c?js)?\s+dev$/.test(commandAt(pid, '.'))) targets.add(pid)

  // pnpm may put Vite and tsx in separate process groups. Also handle a lost PID file.
  for (const owner of listeners()) {
    const server = commandAt(owner, '.')
    if (/\bapps\/server\/(src\/main\.ts|dist\/main\.mjs)$/.test(server)) {
      const parent = Number(query('ps', ['-p', String(owner), '-o', 'ppid=']))
      if (/\bwatch apps\/server\/src\/main\.ts$/.test(commandAt(parent, '.'))) targets.add(parent)
    } else if (!/\/vite\/bin\/vite\.js$/.test(commandAt(owner, 'apps/client'))) {
      throw new Error(`端口 5173 或 2567 被未知进程占用（PID ${owner}），未停止该进程`)
    }
    targets.add(owner)
  }
  for (const target of targets) terminate(target)
  for (let n = 0; n < 50; n++) {
    if (!listeners().length) {
      rmSync(state, { force: true })
      return
    }
    await delay(100)
  }
  throw new Error('端口 5173 或 2567 未释放，请查看 ' + log)
}

async function start() {
  const fd = openSync(log, 'a')
  const proc = spawn('pnpm', ['dev'], {
    detached: true,
    stdio: ['ignore', fd, fd],
    env: { ...process.env, HOST: '127.0.0.1', PORT: '2567', POKER_PROXY: 'http://127.0.0.1:2567' },
  })
  closeSync(fd)
  writeFileSync(state, String(proc.pid))
  proc.unref()
  const deadline = Date.now() + 15000
  while (Date.now() < deadline && proc.exitCode === null && !proc.signalCode) {
    try {
      const response = await fetch(url + 'health', { signal: AbortSignal.timeout(1000) })
      if (response.ok && (await response.json()).game === 'deveek-poker') {
        console.log(url + '   ' + log)
        return
      }
    } catch {}
    await delay(300)
  }
  await stop()
  throw new Error('本机服务未就绪，请查看 ' + log)
}

await stop()
if (action === 'stop') console.log('本地服务已停止')
else await start()
