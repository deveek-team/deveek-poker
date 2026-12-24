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

test('a release updates the idle tab and lets a practice hand finish in another tab', async ({ page, context, baseURL }) => {
  const { version } = await (await fetch(baseURL + '/version.json')).json()
  const next = 'abcdef0123456789'
  let release = version
  let html = version
  let checks = 0
  const origin = createServer(async (req, res) => {
    if (req.url === '/version.json') checks++
    const served = await fetch(baseURL + req.url!, { method: req.method, body: req.method === 'POST' ? await new Response(req as any).text() : undefined })
    res.writeHead(served.status, { 'content-type': served.headers.get('content-type')!, 'cache-control': 'no-store' })
    if (['/', '/index.html', '/sw.js', '/version.json'].includes(req.url!)) {
      const build = req.url === '/' || req.url === '/index.html' ? html : release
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
    await page.getByRole('button', { name: '单人练习' }).click()
    await page.getByRole('button', { name: '开始练习' }).click()
    await expect(page.locator('.game')).toBeVisible()
    const home = await context.newPage()
    await home.goto(url)
    await expect(home.locator('footer')).toContainText(version.slice(0, 7))
    await expect.poll(() => checks).toBeGreaterThan(0)
    // The worker has been published, but a replica still serves the previous HTML.
    release = 'bad0000000000000'
    const state = await home.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready
      const updating = await registration.update()
      const worker = updating.installing!
      return new Promise<string>(resolve => {
        worker.onstatechange = () => {
          if (worker.state === 'redundant' || worker.state === 'activated') resolve(worker.state)
        }
      })
    })
    expect(state).toBe('redundant')
    expect(await home.evaluate(() => caches.keys())).toContain('deveek-static-' + version)
    await expect(home.locator('footer')).toContainText(version.slice(0, 7))
    const before = checks
    html = next
    release = next
    await home.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect.poll(() => checks).toBeGreaterThan(before)
    await expect(home.locator('footer')).toContainText(next.slice(0, 7), { timeout: 15000 })
    expect(await home.evaluate(() => caches.keys())).not.toContain('deveek-static-' + version)
    await expect(page.locator('html')).toHaveAttribute('data-build', version)
    await expect(page.locator('.game')).toBeVisible()
    await page.getByRole('button', { name: '离开房间' }).click()
    await page.getByRole('button', { name: '离开', exact: true }).click()
    await expect(page.locator('footer')).toContainText(next.slice(0, 7))
  } finally {
    origin.closeAllConnections()
    await new Promise<void>(done => origin.close(() => done()))
  }
})
