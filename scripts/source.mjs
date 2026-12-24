import { cpSync, mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, basename, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

const root = mkdtempSync(join(tmpdir(), 'deveek-src-'))
const project = 'LuluPoker-source'
const dist = resolve('release')
const output = join(dist, project + '.zip')
const files = [
  '.prettierrc',
  '.env.example',
  '.dockerignore',
  '.gitignore',
  'README.md',
  'AGENTS.md',
  'DESIGN.md',
  'Dockerfile',
  'compose.yaml',
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'playwright.config.ts',
  'vitest.config.ts',
  'tsconfig.json',
  'apps',
  'packages',
  'scripts',
  'design',
  'docs',
  'tests',
]
const excluded = new Set([
  'dist',
  'build',
  '.gradle',
  '.swiftpm',
  'DerivedData',
  '.local',
  '.git',
  'data',
  'node_modules',
  '.DS_Store',
  'local.properties',
  'xcuserdata',
  '.idea',
  'capacitor-cordova-android-plugins',
  'capacitor-cordova-ios-plugins',
  'test-results',
  'release',
  'playwright-report',
])
function include(path) {
  const file = basename(path)
  if (excluded.has(file) || (file.startsWith('.env') && file !== '.env.example')) return false
  if (/\.(jks|keystore|pem|key|p12|mobileprovision|log|sqlite|apk|ipa|tsbuildinfo)$/.test(path)) return false
  if (path.endsWith('/assets/public') || path.endsWith('/App/App/public')) return false
  return true
}
try {
  mkdirSync(dist, { recursive: true })
  for (const name of files) cpSync(name, join(root, project, name), { recursive: true, filter: include })
  const archive = join(root, project + '.zip')
  execFileSync('zip', ['-qr', archive, project], { cwd: root })
  execFileSync('unzip', ['-tq', archive])
  const entries = execFileSync('unzip', ['-Z1', archive], { encoding: 'utf8' }).trim().split('\n')
  for (const path of entries) assert(path.split('/').every(include), path)
  for (const name of [
    'AGENTS.md',
    'apps/client/android/gradlew',
    'apps/client/ios/App/App.xcodeproj/project.pbxproj',
    'apps/client/public/art/classic.png',
    'packages/protocol/src/index.ts',
    'design/jokers/reference.mjs',
    'scripts/source.mjs',
    'pnpm-lock.yaml',
  ])
    assert(entries.includes(project + '/' + name), name)
  cpSync(archive, output)
  console.log('Source archive verified', output, entries.length, 'entries')
} finally {
  rmSync(root, { recursive: true, force: true })
}
