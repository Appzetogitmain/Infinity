import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { colors } from '../../../shared/tokens/index.ts'
import { recolor, themes } from './theme.ts'

test('the themes are the brand and the colours of the cards', () => {
  assert.equal(themes.Infinity, colors.primary)
  const code = readFileSync(new URL('./ServiceCard.tsx', import.meta.url), 'utf8')
  for (const [name, tint] of Object.entries(themes)) {
    if (name === 'Infinity' || name === 'Grocery') continue // Grocery is darker than its card
    assert.match(code, new RegExp(`, '${name}[^']*', .*'${tint}'\\]`), name)
  }
})

test('white text is readable on every theme', () => {
  for (const [name, tint] of Object.entries(themes)) {
    const [r, g, b] = [1, 3, 5]
      .map((i) => parseInt(tint.slice(i, i + 2), 16) / 255)
      .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4))
    const contrast = 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05)
    assert.ok(contrast >= 3, `${name}: ${contrast.toFixed(2)}`) // large and bold text
  }
})

test('a shade takes the hue of the theme and keeps its lightness and transparency', () => {
  assert.equal(recolor('#D9F5EC', '#0000FF'), '#d9d9f5')
  assert.equal(recolor('#04403A1F', '#FF0000'), '#4004041F')
  assert.equal(recolor('#FFFFFF', themes.Food), '#ffffff')
})
