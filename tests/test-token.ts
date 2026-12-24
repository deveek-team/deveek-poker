import type { Page } from '@playwright/test'

export async function signInTestPlayer(page: Page, name: string) {
  await page.getByLabel('用户名', { exact: true }).fill(name)
  await page.getByLabel('密码', { exact: true }).fill('PokerTest2026!')
  await page.getByLabel('密码', { exact: true }).press('Enter')
}

export async function testToken(url: string, name: string) {
  const response = await fetch(url + '/identity', {
    method: 'POST',
    body: JSON.stringify({ name, password: 'PokerTest2026!' }),
  })
  if (!response.ok) throw new Error('Login failed: ' + response.status)
  return (await response.json()).token as string
}
