import { test, expect, login } from './fixtures'

test('login portrait is optional, follows the account and appears in practice', async ({ page, browser }) => {
  await page.goto('/')
  const portrait = page.locator('.login-joker img')
  await expect(portrait).toHaveAttribute('src', '/art/classic.png')
  await expect(page.locator('.login-joker')).toHaveText('')
  for (const [width, height] of [[1280, 720], [844, 390], [568, 320]]) {
    await page.setViewportSize({ width, height })
    const card = (await portrait.boundingBox())!
    const field = (await page.getByLabel('用户名').boundingBox())!
    const form = (await page.locator('.login > form').boundingBox())!
    expect(Math.abs(card.y - form.y)).toBeLessThan(1)
    expect(Math.abs(card.height - form.height)).toBeLessThan(1)
    expect(card.x + card.width).toBeLessThan(field.x)
    await expect(page.getByRole('button', { name: '登录', exact: true })).toBeInViewport({ ratio: 1 })
  }
  await page.getByRole('button', { name: '选择小丑' }).click()
  const cues: string[] = []
  page.on('request', request => {
    const cue = new URL(request.url()).pathname.match(/^\/sounds\/(joker|tick|flip)\.wav$/)
    if (cue && request.resourceType() !== 'fetch') cues.push(cue[1])
  })
  await page.getByRole('button', { name: '揭晓神秘小丑' }).click()
  await expect(page.locator('.mystery img')).toHaveCSS('opacity', '1')
  await page.getByRole('button', { name: '狗尾巴噜噜' }).click()
  await expect(portrait).toHaveAttribute('src', '/art/lulu.png')
  await expect.poll(() => cues).toEqual(['joker', 'tick'])
  await login(page, 'test_8923')
  await expect(page.locator('.profile img')).toHaveAttribute('src', '/art/lulu.png')
  await page.getByRole('button', { name: '创建房间' }).click()
  await page.getByRole('button', { name: '单人模式' }).click()
  await page.getByRole('button', { name: '开始游戏' }).click()
  await expect(page.locator('.my-profile img.avatar')).toHaveAttribute('src', '/art/lulu.png')
  const other = await browser.newPage()
  try {
    await other.goto('/')
    await login(other, 'TEST_8923')
    await expect(other.locator('.profile img')).toHaveAttribute('src', '/art/lulu.png')
    await other.getByRole('button', { name: '编辑玩家资料' }).click()
    await other.getByRole('button', { name: '经典小丑' }).click()
    const saved = other.waitForResponse((r) => r.url().endsWith('/identity/session'))
    await other.getByRole('button', { name: '保存' }).click()
    expect((await saved).ok()).toBe(true)
    await page.reload()
    await expect(page.locator('.profile img')).toHaveAttribute('src', '/art/classic.png')
  } finally {
    await other.close()
  }
})

test('signs up once, remembers a new tab and signs out across tabs', async ({ page, context, browser }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: '创建房间' })).toHaveCount(0)
  const backdrop = page.locator('.felt, .floaters')
  await expect(backdrop).toHaveCount(2)
  const layers = await backdrop.elementHandles()
  await page.getByLabel('用户名').fill('test_0001')
  await page.getByLabel('密码', { exact: true }).fill('PokerTest2026!')
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await expect(page.locator('.profile')).toContainText('test_0001')
  for (const layer of layers) expect(await layer.evaluate(el => el.isConnected)).toBe(true)
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('PokerTest2026!')
  const tab = await context.newPage()
  await tab.goto('/')
  await expect(tab.locator('.profile')).toContainText('test_0001')
  await tab.getByRole('button', { name: '编辑玩家资料' }).click()
  const loggedOut = tab.waitForResponse((r) => r.url().endsWith('/identity/logout'))
  await tab.getByRole('button', { name: '退出登录' }).click()
  expect((await loggedOut).status()).toBe(204)
  await expect(page.getByLabel('用户名')).toBeVisible()
  await tab.reload()
  await expect(tab.getByLabel('用户名')).toBeVisible()
  const other = await browser.newPage()
  try {
    await other.goto('/')
    await login(other, 'TEST_0001', 'wrong')
    await expect(other.getByRole('alert')).toContainText('密码错误')
    await login(other, 'test_0001', 'PokerTest2026!')
    await expect(other.locator('.profile')).toContainText('test_0001')
    await login(tab, 'test_0002', 'PokerTest2026!')
    await expect(tab.locator('.profile')).toContainText('test_0002')
  } finally {
    await other.close()
  }
})
