import { test as base, type Page } from '@playwright/test'

export { expect } from '@playwright/test'

export const test = base.extend({
  browser: [async ({ browser }, use) => {
    const newContext = browser.newContext
    browser.newContext = async (...args) => {
      const context = await newContext.apply(browser, args)
      await context.addInitScript(() => {
        // Silence output while keeping audio sources and playback clocks observable.
        const audioWindow = window as typeof window & { webkitAudioContext?: typeof AudioContext }
        const NativeAudioContext = audioWindow.AudioContext ?? audioWindow.webkitAudioContext
        if (NativeAudioContext) {
          class SilentAudioContext extends NativeAudioContext {
            private output: GainNode

            constructor(options?: AudioContextOptions) {
              super(options)
              this.output = this.createGain()
              this.output.gain.value = 0
              this.output.connect(super.destination)
            }

            get destination(): AudioDestinationNode {
              return this.output as unknown as AudioDestinationNode
            }
          }
          audioWindow.AudioContext = SilentAudioContext
          if (audioWindow.webkitAudioContext) audioWindow.webkitAudioContext = SilentAudioContext
        }

        const play = HTMLMediaElement.prototype.play
        HTMLMediaElement.prototype.play = function () {
          this.muted = true
          return play.call(this)
        }
      })
      return context
    }
    try {
      await use(browser)
    } finally {
      browser.newContext = newContext
    }
  }, { scope: 'worker' }],
})

let serial = 1000
export async function login(page: Page, name = 'test_' + ++serial, password = '测试密码') {
  await page.getByLabel('用户名', { exact: true }).fill(name)
  await page.getByLabel('密码', { exact: true }).fill(password)
  await page.getByLabel('密码', { exact: true }).press('Enter')
}
