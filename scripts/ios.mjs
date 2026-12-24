import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { cpSync, mkdirSync } from 'node:fs'
const data = resolve('.local/DerivedData')
execFileSync(
  'xcodebuild',
  [
    '-project',
    'apps/client/ios/App/App.xcodeproj',
    '-scheme',
    'App',
    '-configuration',
    'Debug',
    '-destination',
    'generic/platform=iOS Simulator',
    '-derivedDataPath',
    data,
    'CODE_SIGNING_ALLOWED=NO',
    'build',
  ],
  { stdio: 'inherit' },
)
mkdirSync('release', { recursive: true })
cpSync(data + '/Build/Products/Debug-iphonesimulator/App.app', 'release/LuluPoker.app', { recursive: true })
console.log('release/LuluPoker.app')
