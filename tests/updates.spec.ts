import { once } from 'node:events'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test, expect, login } from './fixtures'
import releases from '../apps/client/changelog.json' with { type: 'json' }
import client from '../apps/client/package.json' with { type: 'json' }

test('home version opens the complete changelog offline on a landscape phone', async ({ page, context }) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await page.goto('/')
  await login(page)
  const version = page.getByRole('button', { name: /更新日志/ })
  await expect(version).toContainText('v' + client.version)
  await context.setOffline(true)
  await version.click()
  const dialog = page.getByRole('dialog', { name: '更新日志' })
  await expect(dialog.getByRole('heading', { level: 3 })).toHaveText(
    releases.map(({ version }, i) => 'v' + version + (i === 0 ? '当前版本' : '')),
  )
  const items = dialog.getByRole('listitem')
  await expect(items).toHaveText(releases.flatMap((entry) => entry.changes))
  await items.last().scrollIntoViewIfNeeded()
  await expect(items.last()).toBeInViewport()
  await expect(dialog.getByRole('button', { name: '关闭' })).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await version.click()
  await expect(items.first()).toBeInViewport()
  await dialog.getByRole('button', { name: '关闭' }).click()
  await expect(dialog).toHaveCount(0)
})

test('manual repair restores missing and corrupt offline files without losing the session or preferences', async ({ page }) => {
  await page.goto('/')
  await login(page)
  await page.getByRole('button', { name: /更新日志/ }).click()
  const repair = page.getByRole('button', { name: '修复缓存' })
  await expect(repair).toBeVisible({ timeout: 15000 })
  const prefs = await page.evaluate(async () => {
    const cache = await caches.open('deveek-static-' + document.documentElement.dataset.build)
    await cache.delete('/index.html')
    await cache.put('/app.webmanifest', new Response('corrupt'))
    return localStorage.getItem('poker-prefs')
  })
  await page.getByRole('button', { name: '检查更新' }).click()
  await expect(page.getByText('已是最新版本')).toBeVisible()
  await repair.click()
  await expect(page.getByText('缓存已修复')).toBeVisible({ timeout: 15000 })
  await page.getByRole('button', { name: '重新加载' }).click()
  await expect(page.getByRole('dialog', { name: '更新日志' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '创建房间' })).toBeVisible()
  const restored = await page.evaluate(async () => {
    const cache = await caches.open('deveek-static-' + document.documentElement.dataset.build)
    return {
      prefs: localStorage.getItem('poker-prefs'),
      html: await (await cache.match('/index.html'))?.text(),
      manifest: await (await cache.match('/app.webmanifest'))?.json(),
    }
  })
  expect(restored.prefs).toBe(prefs)
  expect(restored.html).toContain('data-build=')
  expect(restored.manifest.name).toBeTruthy()
})

test('without a worker, checks retry and verify the new entry before leaving the changelog', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'serviceWorker', { value: undefined }))
  const entry = await page.goto('/?source=invite')
  const html = await entry!.text()
  await login(page)
  await page.getByRole('button', { name: /更新日志/ }).click()
  const original = (await page.locator('html').getAttribute('data-build'))!
  const next = 'abcdef0123456789'
  let checks = 0
  await page.route('**/version.json*', route => {
    checks++
    return checks === 1 ? route.fulfill({ status: 503 }) : route.fulfill({ json: { version: next } })
  })
  await page.getByRole('button', { name: '检查更新' }).click()
  await expect(page.getByText('更新失败，将自动重试')).toBeVisible()
  await expect.poll(() => checks, { timeout: 15000 }).toBeGreaterThan(1)
  // A lagging replica still returns the previous HTML.
  await expect(page.getByRole('button', { name: '立即重试' })).toBeVisible()
  await page.route('**/?source=invite&_build=*', route =>
    route.fulfill({ contentType: 'text/html', body: html.replace(original, next) }))
  await page.getByRole('button', { name: '立即重试' }).click()
  await expect(page.getByText('新版本已就绪')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-build', original)
  await page.getByRole('button', { name: '立即更新' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-build', next)
  await expect(page).toHaveURL(/source=invite/)
  await expect(page.getByRole('button', { name: '创建房间' })).toBeVisible()
})

test('the HTML, worker and uncached version endpoint identify the same build', async ({ request }) => {
  const manifest = await request.get('/version.json')
  expect(manifest.headers()['cache-control']).toBe('no-store')
  const { version } = await manifest.json()
  expect(version).toMatch(/^[a-f0-9]{16}$/)
  for (const path of ['/', '/index.html', '/sw.js']) {
    const response = await request.get(path)
    expect(response.headers()['cache-control']).toBe('no-store')
    expect(await response.text()).toContain(path === '/sw.js' ? `const VERSION="${version}"` : `data-build="${version}"`)
  }
})

test('a release prompts without silent reload, transitions smoothly on click, and fresh tabs load the new build directly', async ({ page, context, baseURL }) => {
  const { version } = await (await fetch(baseURL + '/version.json')).json()
  const next = 'abcdef0123456789'
  let release = version
  let html = version
  let checks = 0
  const origin = createServer(async (req, res) => {
    const pathname = new URL(req.url!, 'http://127.0.0.1').pathname
    if (pathname === '/version.json') checks++
    const served = await fetch(baseURL + req.url!, { method: req.method, body: req.method === 'POST' ? await new Response(req as any).text() : undefined })
    res.writeHead(served.status, { 'content-type': served.headers.get('content-type')!, 'cache-control': 'no-store' })
    if (['/', '/index.html', '/sw.js', '/version.json'].includes(pathname)) {
      const build = pathname === '/' || pathname === '/index.html' ? html : release
      res.end((await served.text()).replace(version, build))
    } else res.end(Buffer.from(await served.arrayBuffer()))
  })
  origin.listen(0, '127.0.0.1')
  await once(origin, 'listening')
  const url = 'http://127.0.0.1:' + (origin.address() as AddressInfo).port
  try {
    await page.goto(url)
    await login(page)
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
    // Production builds must ignore the dev-only updatePreview parameter.
    await expect(page.getByRole('button', { name: /发现新版本|新版本已就绪/ })).toHaveCount(0)
    await page.getByRole('button', { name: '创建房间' }).click()
    await page.getByRole('button', { name: '单人模式' }).click()
    await page.getByRole('button', { name: '开始游戏' }).click()
    await expect(page.locator('.game')).toBeVisible()
    const home = await context.newPage()
    await home.goto(url + '/?updatePreview=ready')
    await expect(home.locator('footer')).toContainText(version.slice(0, 7))
    await expect(home.getByRole('button', { name: /更新新版/ })).toHaveCount(0)
    await expect.poll(() => checks).toBeGreaterThan(0)
    // The worker has been published, but a replica still serves the previous HTML.
    release = 'bad0000000000000'
    await home.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(home.getByRole('button', { name: /更新日志.*更新失败/ })).toBeVisible()
    expect(await home.evaluate(() => caches.keys())).toContain('deveek-static-' + version)
    expect(await home.evaluate(() => caches.keys())).not.toContain('deveek-static-' + release)
    await expect(home.locator('footer')).toContainText(version.slice(0, 7))
    // Publish matching HTML and worker: home should NOT silently reload; it should show the update pill.
    const before = checks
    html = next
    release = next
    await home.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect.poll(() => checks).toBeGreaterThan(before)
    const homeUpdateBtn = home.getByRole('button', { name: /新版本已就绪/ })
    await expect(homeUpdateBtn).toBeVisible({ timeout: 15000 })
    await expect(home.locator('html')).toHaveAttribute('data-build', version)
    expect(await home.evaluate(() => caches.keys())).not.toContain('deveek-static-' + version)
    // Clicking the update pill smoothly switches to the new build without a login screen flash.
    await homeUpdateBtn.click()
    await expect(home.locator('html')).toHaveAttribute('data-build', next, { timeout: 15000 })
    await expect(home.locator('footer')).toContainText(next.slice(0, 7))
    await expect(home.getByRole('button', { name: '创建房间' })).toBeVisible()
    await expect(home.getByRole('button', { name: /新版本已就绪/ })).toHaveCount(0)
    // The active game tab stayed uninterrupted on the previous build, and leaving returns to home with the prompt.
    await expect(page.locator('html')).toHaveAttribute('data-build', version)
    await expect(page.locator('.game')).toBeVisible()
    await page.getByRole('button', { name: '离开房间' }).click()
    await page.getByRole('button', { name: '离开', exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('data-build', version)
    const pageUpdateBtn = page.getByRole('button', { name: /新版本已就绪/ })
    await expect(pageUpdateBtn).toBeVisible()
    await pageUpdateBtn.click()
    await expect(page.locator('html')).toHaveAttribute('data-build', next, { timeout: 15000 })
    await expect(page.locator('footer')).toContainText(next.slice(0, 7))
    // Fresh navigation after another release loads the newest HTML directly via network-first navigation,
    // silently syncing the service worker in the background without prompting for a second reload.
    const latest = '1122334455667788'
    html = latest
    release = latest
    const fresh = await context.newPage()
    await fresh.goto(url)
    await expect(fresh.locator('html')).toHaveAttribute('data-build', latest)
    await expect(fresh.locator('footer')).toContainText(latest.slice(0, 7))
    await expect(fresh.getByRole('button', { name: '创建房间' })).toBeVisible()
    await expect.poll(async () => {
      const names = await fresh.evaluate(() => caches.keys())
      return names.includes('deveek-static-' + latest)
    }, { timeout: 15000 }).toBe(true)
    await expect(fresh.getByRole('button', { name: /新版本已就绪/ })).toHaveCount(0)
    await fresh.close()
  } finally {
    origin.closeAllConnections()
    await new Promise<void>(done => origin.close(() => done()))
  }
})
