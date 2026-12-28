import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

const manifests = [
  'package.json',
  'apps/client/package.json',
  'apps/server/package.json',
  'packages/poker-engine/package.json',
  'packages/protocol/package.json',
]
const android = 'apps/client/android/app/build.gradle'
const ios = 'apps/client/ios/App/App.xcodeproj/project.pbxproj'
const changelog = 'apps/client/changelog.json'
const read = path => readFileSync(path, 'utf8')
const json = value => JSON.stringify(value, null, 2) + '\n'
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()

if (git('rev-parse', '--show-prefix') || !git('branch', '--show-current')) {
  throw new Error('请在当前分支的仓库根目录运行')
}
if (git('status', '--porcelain=v1', '--untracked-files=all')) {
  throw new Error('请先提交工作区改动，再升版')
}

const [target, ...lines] = process.argv.slice(2)
const changes = lines.map(line => line.trim())
if (!changes.length || changes.some(line => !line)) throw new Error('请逐条提供非空更新内容')

const releases = JSON.parse(read(changelog))
const current = releases[0].version
const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
if (!versionPattern.test(current)) throw new Error('请检查当前版本号')
const next = target === 'patch' ? current.replace(/\d+$/, n => String(Number(n) + 1)) : target
if (!versionPattern.test(next) || next.localeCompare(current, 'en', { numeric: true }) <= 0) {
  throw new Error('目标版本号应为高于 ' + current + ' 的 X.Y.Z')
}

// 先核对全部来源，避免某个平台校验失败时已改写其他文件。
const updates = new Map()
for (const path of manifests) {
  const pkg = JSON.parse(read(path))
  if (pkg.version !== current) throw new Error(path + ' 版本与日志不一致')
  updates.set(path, json({ ...pkg, version: next }))
}

function updateNative(path, versionField, buildField) {
  const source = read(path)
  const versions = [...source.matchAll(versionField)]
  const builds = [...source.matchAll(buildField)]
  if (!versions.length || versions.some(match => match[2] !== current)) {
    throw new Error(path + ' 版本与日志不一致')
  }
  if (builds.length !== versions.length || builds.some(match => match[2] !== builds[0][2])) {
    throw new Error(path + ' 构建号缺失或不一致')
  }
  const build = Number(builds[0][2]) + 1
  updates.set(path, source
    .replace(versionField, (_, prefix) => prefix + next)
    .replace(buildField, (_, prefix) => prefix + build))
}

updateNative(android, /^(\s*versionName\s+")([^"]+)(?=")/gm, /^(\s*versionCode\s+)(\d+)$/gm)
updateNative(ios, /^(\s*MARKETING_VERSION = )([^;]+)(?=;)/gm, /^(\s*CURRENT_PROJECT_VERSION = )(\d+)(?=;)/gm)
updates.set(changelog, json([{ version: next, changes }, ...releases]))

for (const [path, content] of updates) writeFileSync(path, content)
console.log('v' + current + ' → v' + next)
