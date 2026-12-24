import { existsSync, mkdirSync, openSync, closeSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'

const local = resolve('.local')
const env = process.env
const sdk = existsSync(local + '/sdk') ? local + '/sdk' : env.ANDROID_HOME || env.ANDROID_SDK_ROOT
if (!sdk) throw Error('需要 Android SDK 和 Deveek_API36 模拟器')
const avds = [local + '/android-user/avd', local + '/avd'].find((path) =>
  existsSync(path + '/Deveek_API36.ini'),
)
if (avds) {
  env.ANDROID_HOME = sdk
  env.ANDROID_USER_HOME = env.ANDROID_EMULATOR_HOME = local + '/android-user'
  env.ANDROID_AVD_HOME = avds
}
const serial = env.POKER_EMULATOR || 'emulator-5584'
if (!/^emulator-\d+$/.test(serial)) throw Error('仅可用于项目模拟器')
const adb = (...args) =>
  spawnSync(sdk + '/platform-tools/adb', ['-s', serial, ...args], {
    encoding: 'utf8',
    timeout: 10000,
  }).stdout?.trim()
let machine
try {
  if (adb('get-state') !== 'device') {
    mkdirSync(local, { recursive: true })
    const log = openSync(local + '/test-emulator.log', 'a')
    machine = spawn(
      sdk + '/emulator/emulator',
      [
        '-avd',
        'Deveek_API36',
        '-port',
        serial.split('-')[1],
        '-no-snapshot',
        '-no-audio',
        '-no-window',
        '-gpu',
        'swiftshader',
        '-memory',
        '2304',
        '-no-boot-anim',
        '-no-metrics',
      ],
      { stdio: ['ignore', log, log] },
    )
    closeSync(log)
    for (let i = 0; i < 150; i++) {
      if (machine.exitCode !== null) throw Error('模拟器启动失败，请查看 .local/test-emulator.log')
      if (adb('shell', 'getprop', 'sys.boot_completed') === '1') break
      await delay(1000)
    }
  }
  await import('./test-android.mjs')
} finally {
  if (machine && machine.exitCode === null) {
    const stopped = once(machine, 'exit')
    if (adb('emu', 'avd', 'name')?.split(/\r?\n/)[0] === 'Deveek_API36') adb('emu', 'kill')
    else machine.kill()
    const timer = setTimeout(() => machine.kill(), 15000)
    await stopped
    clearTimeout(timer)
  }
}
