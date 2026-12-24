import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, copyFileSync } from 'node:fs'
import { resolve } from 'node:path'
const local = resolve('.local')
const java = local + '/amazon-corretto-21.jdk/Contents/Home'
if (existsSync(java)) process.env.JAVA_HOME = java
if (existsSync(local + '/sdk')) process.env.ANDROID_HOME = local + '/sdk'
if (
  !process.env.ANDROID_HOME &&
  !process.env.ANDROID_SDK_ROOT &&
  !existsSync('apps/client/android/local.properties')
) {
  console.error('请先配置 Android SDK 36。详见 docs/DEVELOPMENT.md 的移动端章节。')
  process.exit(1)
}
const wrapper = process.platform === 'win32' ? 'gradlew.bat' : './gradlew'
const result = spawnSync(wrapper, [':app:assembleDebug', '--no-daemon', '--console=plain'], {
  cwd: 'apps/client/android',
  stdio: 'inherit',
  env: {
    ...process.env,
    GRADLE_USER_HOME: process.env.GRADLE_USER_HOME || local + '/gradle',
    ANDROID_USER_HOME: process.env.ANDROID_USER_HOME || local + '/android-user',
  },
})
if (result.status !== 0) throw result.error || new Error('Android build failed')
mkdirSync('release', { recursive: true })
copyFileSync(
  'apps/client/android/app/build/outputs/apk/debug/app-debug.apk',
  'release/lulu-poker-debug.apk',
)
console.log('release/lulu-poker-debug.apk')
