// Generates apps/client/public/fonts/QiuYeYuanTi-16-core.woff2 (containing every BMP glyph
// used across Lulu Poker's UI, protocol, engine copy, and changelog) and updates the disjoint
// unicode-range @font-face rules in apps/client/src/fonts.css so cold loads only download
// the ~80 KB core slice while rare user-entered characters seamlessly fall back to the full
// QiuYeYuanTi-16.woff2 webfont.
//
// Usage:
//   SUBSET_FONT_PATH=/path/to/subset-font node scripts/font-subset.mjs
//   (or install subset-font temporarily in a scratch directory / global node_modules)

import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const require = createRequire(import.meta.url)

function loadSubsetFont() {
  const custom = process.env.SUBSET_FONT_PATH
  if (custom) return require(custom)
  return require('subset-font')
}

function collectFiles(dir, exts, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) collectFiles(full, exts, out)
    else if (exts.some((ext) => entry.name.endsWith(ext))) out.push(full)
  }
  return out
}

function toRanges(codePoints) {
  const ranges = []
  for (const cp of codePoints) {
    const last = ranges[ranges.length - 1]
    if (last && cp === last[1] + 1) last[1] = cp
    else ranges.push([cp, cp])
  }
  return ranges
}

function complementRanges(ranges, max = 0x10ffff) {
  const comp = []
  let cursor = 0
  for (const [start, end] of ranges) {
    if (cursor < start) comp.push([cursor, start - 1])
    cursor = end + 1
  }
  if (cursor <= max) comp.push([cursor, max])
  return comp
}

function formatRanges(ranges) {
  return ranges
    .map(([a, b]) =>
      a === b
        ? `U+${a.toString(16).toUpperCase()}`
        : `U+${a.toString(16).toUpperCase()}-${b.toString(16).toUpperCase()}`,
    )
    .join(',')
}

const sourceFiles = [
  ...collectFiles(join(root, 'apps/client/src'), ['.ts', '.tsx', '.css']),
  join(root, 'apps/client/changelog.json'),
  join(root, 'apps/client/index.html'),
  ...collectFiles(join(root, 'packages/protocol/src'), ['.ts']),
  ...collectFiles(join(root, 'packages/poker-engine/src'), ['.ts']),
]

const chars = new Set()
// Always include printable ASCII and common fullwidth Chinese punctuation.
for (let cp = 0x20; cp <= 0x7e; cp++) chars.add(cp)
for (const extra of '，。！？、；：‘’“”（）【】《》—…·￥±×÷★☆♥♦♠♣') {
  chars.add(extra.codePointAt(0))
}

for (const file of sourceFiles) {
  if (file.endsWith('.test.ts') || file.endsWith('fonts.css')) continue
  const content = readFileSync(file, 'utf8')
  for (const ch of content) {
    const cp = ch.codePointAt(0)
    if (cp >= 0x20 && cp <= 0xffff) chars.add(cp)
  }
}

const sorted = [...chars].sort((a, b) => a - b)
const coreRanges = toRanges(sorted)
const fallbackRanges = complementRanges(coreRanges)

const subsetFont = loadSubsetFont()
const fullPath = join(root, 'apps/client/public/fonts/QiuYeYuanTi-16.woff2')
const corePath = join(root, 'apps/client/public/fonts/QiuYeYuanTi-16-core.woff2')
const fullBytes = readFileSync(fullPath)
const text = sorted.map((cp) => String.fromCodePoint(cp)).join('')
const coreBytes = await subsetFont(fullBytes, text, { targetFormat: 'woff2' })
writeFileSync(corePath, coreBytes)

const fontsCssPath = join(root, 'apps/client/src/fonts.css')
const fontsCss = readFileSync(fontsCssPath, 'utf8')
const startMarker = '/* @font-subset:start */'
const endMarker = '/* @font-subset:end */'
const startIdx = fontsCss.indexOf(startMarker)
const endIdx = fontsCss.indexOf(endMarker)
if (startIdx < 0 || endIdx < 0 || endIdx <= startIdx) {
  throw new Error('Missing /* @font-subset:start */ ... /* @font-subset:end */ markers in apps/client/src/fonts.css')
}

const generatedBlock = `${startMarker}
@font-face {
  font-family: 'QiuYeYuanTi 16';
  font-style: normal;
  font-display: swap;
  font-weight: 400;
  src: url('/fonts/QiuYeYuanTi-16-core.woff2') format('woff2');
  unicode-range: ${formatRanges(coreRanges)};
}

@font-face {
  font-family: 'QiuYeYuanTi 16';
  font-style: normal;
  font-display: swap;
  font-weight: 400;
  src: url('/fonts/QiuYeYuanTi-16.woff2') format('woff2');
  unicode-range: ${formatRanges(fallbackRanges)};
}
${endMarker}`

const updatedCss =
  fontsCss.slice(0, startIdx) + generatedBlock + fontsCss.slice(endIdx + endMarker.length)
writeFileSync(fontsCssPath, updatedCss)

console.log(
  `wrote QiuYeYuanTi-16-core.woff2 (${sorted.length} codepoints, ${(coreBytes.length / 1024).toFixed(1)} KB vs ${(fullBytes.length / 1024).toFixed(1)} KB full)`,
)
