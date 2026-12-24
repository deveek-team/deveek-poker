import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JOKERS } from '@deveek/protocol'
const ios = 'apps/client/ios/App/'
const app = ios + 'App/'
execFileSync('plutil', ['-lint', app + 'Info.plist', ios + 'App.xcodeproj/project.pbxproj'], {
  stdio: 'inherit',
})
execFileSync(
  'swiftc',
  [
    '-frontend',
    '-parse',
    app + 'AppDelegate.swift',
    app + 'SceneDelegate.swift',
    ios + 'CapApp-SPM/Sources/CapApp-SPM/CapApp-SPM.swift',
  ],
  { stdio: 'inherit' },
)
const config = JSON.parse(readFileSync(app + 'capacitor.config.json', 'utf8'))
assert.equal(config.appId, 'com.deveek.poker')
for (const file of ['index.html', 'sw.js', ...JOKERS.map((j) => 'art/' + j.id + '.png')]) {
  assert(readFileSync(app + 'public/' + file).equals(readFileSync('apps/client/dist/' + file)), file)
}
console.log(
  'Swift syntax, project metadata and the synchronized game assets passed. Native compilation requires Xcode.',
)
