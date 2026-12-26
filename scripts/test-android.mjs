import { signInTestPlayer } from '../tests/test-token.ts'
import { chromium } from '@playwright/test'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'

const serial = process.env.POKER_EMULATOR || 'emulator-5584'
if (!/^emulator-\d+$/.test(serial)) throw Error('仅可用于项目专用 Android 模拟器')
const adbPath = existsSync('.local/sdk/platform-tools/adb') ? '.local/sdk/platform-tools/adb' : 'adb'
const adb = (...args) =>
  execFileSync(adbPath, ['-s', serial, ...args], { timeout: 30000, maxBuffer: 16 * 1024 * 1024 })
const shell = (...args) =>
  adb('shell', ...args)
    .toString()
    .trim()
const packageId = 'com.deveek.poker'
const port = 26582
const button = (p, name) => p.getByRole('button', { name, exact: true })
const shot = (name) =>
  writeFileSync('.local/previews/android-' + name + '.png', adb('exec-out', 'screencap', '-p'))
async function wait(check) {
  for (let i = 0; i < 80; i++) {
    try {
      if (await check()) return
    } catch {}
    await delay(250)
  }
  throw Error('等待失败 ' + check)
}
mkdirSync('.local/previews', { recursive: true })
assert.equal(shell('getprop', 'sys.boot_completed'), '1')
assert.equal(adb('emu', 'avd', 'name').toString().split(/\r?\n/)[0], 'Deveek_API36')
await wait(
  () =>
    shell('getprop', 'init.svc.bootanim') !== 'running' &&
    shell('dumpsys', 'webviewupdate').includes('Current WebView package'),
)
assert.match(adb('install', '-r', 'release/lulu-poker-debug.apk').toString(), /Success/)
const oldRotation = shell('settings', 'get', 'system', 'user_rotation')
const oldAuto = shell('settings', 'get', 'system', 'accelerometer_rotation')
const offline = shell('cmd', 'connectivity', 'airplane-mode')
const server = spawn(process.execPath, ['apps/server/dist/main.mjs'], {
  env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', POKER_DB: ':memory:', DATABASE_URL: '' },
  stdio: 'inherit',
})
const end = once(server, 'exit')
let forward, app, desktop, page
try {
  await wait(() => fetch('http://127.0.0.1:' + port + '/health').then((r) => r.ok))
  shell('settings', 'put', 'system', 'accelerometer_rotation', '0')
  shell('settings', 'put', 'system', 'user_rotation', '0')
  shell('cmd', 'connectivity', 'airplane-mode', 'disable')
  shell('am', 'force-stop', packageId)
  console.log(shell('am', 'start', '-W', '-n', packageId + '/.MainActivity'))
  const pid = shell('pidof', packageId)
  assert.match(pid, /^\d+$/)
  forward = adb('forward', 'tcp:0', 'localabstract:webview_devtools_remote_' + pid)
    .toString()
    .trim()
  const endpoint = 'http://127.0.0.1:' + forward
  // A freshly booted Android system may recreate the activity during configuration.
  let targetId, stableSince
  await wait(async () => {
    const list = await fetch(endpoint + '/json/list').then((r) => r.json())
    const id = list.find((p) => p.type === 'page' && p.url.startsWith('http://localhost'))?.id
    if (!id || targetId !== id) {
      targetId = id
      stableSince = Date.now()
      return false
    }
    return Date.now() - stableSince > 3000
  })
  await wait(() => shell('dumpsys', 'activity', 'activities').includes(packageId + '/.MainActivity'))
  app = await chromium.connectOverCDP(endpoint, { noDefaults: true })
  page = app.contexts()[0].pages()[0]
  page.setDefaultTimeout(12000)
  page.on('pageerror', (e) => console.error('Android application error', e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error(msg.text().slice(0, 200))
  })
  console.log('WebView', page.url())
  await page.getByLabel('服务器', { exact: true }).fill('http://10.0.2.2:' + port)
  await button(page, '保存地址').click()
  await signInTestPlayer(page, 'test_0001')
  await button(page, '创建房间').waitFor()
  shell('cmd', 'connectivity', 'airplane-mode', 'enable')
  assert.equal(shell('cmd', 'connectivity', 'airplane-mode'), 'enabled')
  await delay(1200)
  shot('home')
  await button(page, '编辑玩家资料').click()
  await button(page, '月夜小丑').click()
  await button(page, '保存').click()
  await button(page, '创建房间').click()
  await button(page, '单人模式').click()
  await button(page, '开始游戏').click()
  await button(page, '弃牌').waitFor()
  assert.equal(await page.locator('.seat').count(), 3)
  assert.equal(await page.locator('.inhand .card').count(), 2)
  assert.equal(await page.locator('.my-profile .avatar').getAttribute('src'), '/art/classic.png')
  shot('practice')
  await button(page, '弃牌').click()
  await page.locator('.outcome').waitFor({ timeout: 25000 })
  console.log('Practice in airplane mode passed')
  await button(page, '离开房间').click()
  await button(page, '离开').click()
  shell('cmd', 'connectivity', 'airplane-mode', 'disable')
  await delay(2500)
  await page.locator('.online').waitFor({ timeout: 27000 })
  await button(page, '创建房间').click()
  await page.locator('dialog').getByRole('button', { name: '创建房间' }).click()
  const code = await page.locator('.room-heading b').innerText()
  assert.match(code, /^\d{6}$/)
  desktop = await chromium.launch({
    channel: process.env.PW_BUNDLED ? 'chromium' : 'chrome',
    args: ['--enable-unsafe-swiftshader'],
  })
  const web = await desktop.newPage()
  web.setDefaultTimeout(10000)
  await web.goto('http://127.0.0.1:' + port + '/?room=' + code)
  await signInTestPlayer(web, 'test_0002')
  await web.locator('dialog').getByRole('button', { name: '加入房间' }).click()
  await button(page, '开始游戏').click()
  await button(page, '跟注 10').waitFor()
  assert.equal(await page.locator('.my-state .wager').innerText(), '10')
  assert.equal(await page.locator('.seat .wager').innerText(), '20')
  await button(page, '查看本轮下注').click()
  assert.equal(await page.locator('.bets-summary b').innerText(), '30')
  await button(page, '关闭').click()
  assert.equal(await page.locator('.seat .card').count(), 0)
  assert.equal(await web.locator('.seat .card').count(), 0)
  await button(page, '跟注 10').click()
  await page.locator('.my-state .wager[data-bet="20"]').waitFor()
  await button(web, '过牌').click()
  await page.waitForFunction(() => innerWidth > innerHeight)
  await delay(600)
  assert.equal(await page.locator('.inhand .card').count(), 2)
  await button(web, '过牌').click()
  await button(page, '过牌').waitFor()
  assert.equal(await page.locator('.wager.empty').count(), 2)
  shot('online')
  await button(page, '过牌').click()
  for (let i = 0; i < 2; i++) {
    await button(web, '过牌').click()
    await button(page, '过牌').click()
  }
  await page.locator('.outcome').waitFor()
  assert.equal(await page.locator('.outcome').innerText(), await web.locator('.outcome').innerText())
  assert.equal(await page.locator('.seat .card').count(), 2)
  assert.equal(await page.locator('.board .card').count(), 5)
  console.log('APK and Chrome hold’em showdown passed')
  await button(page, '返回房间').click()
  await page.locator('.entry').nth(1).waitFor()
  for (let i = 0; i < 6; i++) {
    await button(page, '添加陪练').click()
    await page
      .locator('.entry')
      .nth(i + 2)
      .waitFor()
  }
  await button(page, '开始游戏').click()
  const avatars = page.locator('.player .avatar')
  await avatars.nth(7).waitFor()
  await page.waitForFunction(() => innerWidth > innerHeight)
  const artwork = await avatars.evaluateAll((nodes) =>
    nodes.map((img) => {
      const b = img.getBoundingClientRect()
      if (b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight)
        throw Error('Seat clipped')
      if (img.naturalWidth !== 71 || img.naturalHeight !== 95) throw Error('Missing card')
      return img.src
    }),
  )
  assert(artwork.every((src) => src.endsWith('/art/classic.png')))
  assert.equal(await page.locator('.wager').count(), 8)
  assert(
    await page.locator('.wager').evaluateAll((nodes) =>
      nodes.every((node) => {
        const b = node.getBoundingClientRect()
        return (
          b.left >= 0 &&
          b.top >= 0 &&
          b.right <= innerWidth &&
          b.bottom <= innerHeight &&
          node.scrollWidth <= node.clientWidth + 1
        )
      }),
    ),
  )
  shot('full-landscape')
  console.log('All eight seat portraits visible in landscape on Android')
  await button(page, '离开房间').click()
  await button(page, '离开').click()
} catch (e) {
  console.error('Android smoke test failure', e.message)
  const logs = adb('logcat', '-d', '-t', '1200')
    .toString()
    .split('\n')
    .filter((l) => /AndroidRuntime|com.deveek.poker|chromium|WebView|Capacitor|FATAL/.test(l))
  writeFileSync('.local/android-test-failure.log', logs.join('\n'))
  console.error(
    logs
      .filter((line) => /crash|killed|FATAL|AndroidRuntime|error|ANR|kill /i.test(line))
      .slice(-10)
      .join('\n'),
  )
  shot('failure')
  throw e
} finally {
  await desktop?.close()
  await app?.close()
  if (forward) adb('forward', '--remove', 'tcp:' + forward)
  shell('settings', 'put', 'system', 'user_rotation', oldRotation)
  shell('settings', 'put', 'system', 'accelerometer_rotation', oldAuto)
  shell('cmd', 'connectivity', 'airplane-mode', offline === 'enabled' ? 'enable' : 'disable')
  server.kill('SIGTERM')
  await end
}
