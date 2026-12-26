import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const srcDir = import.meta.dirname
const cssFiles = readdirSync(srcDir)
  .filter((f) => f.endsWith('.css'))
  .sort()
const tsxFiles = readdirSync(srcDir)
  .filter((f) => f.endsWith('.tsx'))
  .sort()

const ALLOWED_FONT_SIZE_TOKENS = new Set([
  '--fs-title',
  '--fs-lead',
  '--fs-body',
  '--fs-ui',
  '--fs-meta',
  '--fs-badge',
])

const ALLOWED_FONT_FAMILY_TOKENS = new Set(['--text', '--amount', '--display'])

function stripComments(css: string) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

describe('unified typography scale and token guard', () => {
  it('defines the canonical 6-step typography scale and 3 font families in fonts.css', () => {
    const fontsCss = stripComments(readFileSync(resolve(srcDir, 'fonts.css'), 'utf8'))
    for (const token of ALLOWED_FONT_SIZE_TOKENS) {
      expect(fontsCss, `missing ${token} in fonts.css`).toContain(`${token}:`)
    }
    for (const token of ALLOWED_FONT_FAMILY_TOKENS) {
      expect(fontsCss, `missing ${token} in fonts.css`).toContain(`${token}:`)
    }
    expect(fontsCss).toContain('--lh-tight:')
    expect(fontsCss).toContain('--lh-ui:')
    expect(fontsCss).toContain('--lh-body:')
  })

  it('forbids raw font-size, font shorthand, or raw font-family outside fonts.css', () => {
    const violations: string[] = []
    for (const file of cssFiles) {
      if (file === 'fonts.css') continue
      const content = stripComments(readFileSync(resolve(srcDir, file), 'utf8'))
      const lines = content.split('\n')
      lines.forEach((rawLine, index) => {
        const line = rawLine.trim()
        if (!line) return

        // Disallow defining --fs-* outside fonts.css
        if (/^--fs-[a-z-]+\s*:/.test(line)) {
          violations.push(`${file}:${index + 1} redefines font-size token: ${line}`)
        }

        // Check `font:` shorthand — only `font: inherit;` is allowed outside fonts.css
        const fontShorthand = line.match(/^font\s*:\s*([^;]+);?/)
        if (fontShorthand) {
          const val = fontShorthand[1].trim()
          if (val !== 'inherit') {
            violations.push(`${file}:${index + 1} uses raw font shorthand (use font-family/font-size/line-height with tokens): ${line}`)
          }
        }

        // Check `font-size:` — only `var(--fs-*)`, `inherit`, or `0` are allowed
        const fontSize = line.match(/^font-size\s*:\s*([^;]+);?/)
        if (fontSize) {
          const val = fontSize[1].trim()
          const varMatch = val.match(/^var\((--fs-[a-z-]+)\)$/)
          const allowed = val === 'inherit' || val === '0' || (varMatch !== null && ALLOWED_FONT_SIZE_TOKENS.has(varMatch[1]))
          if (!allowed) {
            violations.push(`${file}:${index + 1} uses non-token font-size: ${line}`)
          }
        }

        // Check `font-family:` — only canonical family tokens or `inherit`
        const fontFamily = line.match(/^font-family\s*:\s*([^;]+);?/)
        if (fontFamily) {
          const val = fontFamily[1].trim()
          const varMatch = val.match(/^var\((--[a-z-]+)\)$/)
          const allowed = val === 'inherit' || (varMatch !== null && ALLOWED_FONT_FAMILY_TOKENS.has(varMatch[1]))
          if (!allowed) {
            violations.push(`${file}:${index + 1} uses non-token font-family: ${line}`)
          }
        }
      })
    }
    expect(violations).toEqual([])
  })

  it('forbids inline fontSize or fontFamily styles in TSX components', () => {
    const violations: string[] = []
    for (const file of tsxFiles) {
      const lines = readFileSync(resolve(srcDir, file), 'utf8').split('\n')
      lines.forEach((line, index) => {
        if (/\b(fontSize|fontFamily)\s*:/.test(line)) {
          violations.push(`${file}:${index + 1} uses inline typography style: ${line.trim()}`)
        }
      })
    }
    expect(violations).toEqual([])
  })
})
