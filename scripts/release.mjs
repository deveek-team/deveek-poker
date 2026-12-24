import { execFileSync } from 'node:child_process'
import { mkdirSync, copyFileSync, cpSync, chmodSync, mkdtempSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'

const build = mkdtempSync(join(tmpdir(), 'deveek-'))
const dest = join(build, 'LuluPoker')
mkdirSync(dest)
const out = resolve('release')
mkdirSync(out, { recursive: true })
execFileSync(
  'pnpm',
  [
    '--filter',
    '@deveek/server',
    'exec',
    'esbuild',
    'src/main.ts',
    '--bundle',
    '--format=esm',
    '--platform=node',
    '--target=node24',
    '--legal-comments=linked',
    '--external:pg-native',
    '--external:bufferutil',
    '--external:utf-8-validate',
    '--banner:js=import {createRequire as createBundleRequire} from "node:module"; const require = createBundleRequire(import.meta.url);',
    '--outfile=' + join(dest, 'server.mjs'),
  ],
  { stdio: 'inherit' },
)
cpSync('apps/client/dist', join(dest, 'apps/client/dist'), { recursive: true })
for (const name of ['start.command', 'start.mjs', 'README.md'])
  copyFileSync('scripts/portable/' + name, join(dest, name))
chmodSync(join(dest, 'start.command'), 0o755)
for (const font of ['press-start-2p', 'fusion-pixel-12px-monospaced-sc']) {
  copyFileSync(
    'apps/client/node_modules/@fontsource/' + font + '/LICENSE',
    join(dest, 'LICENSE-' + font + '.txt'),
  )
}
execFileSync('zip', ['-qr', '-FS', join(out, 'LuluPoker.zip'), 'LuluPoker'], { cwd: build })
console.log('Portable app staged at ' + dest)
