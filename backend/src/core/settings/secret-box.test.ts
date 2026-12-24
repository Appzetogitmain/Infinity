import { describe, expect, it } from 'vitest'
import { open, seal } from './secret-box'

const key = 'a'.repeat(64)

describe('secret box', () => {
  it('returns what was sealed, and never stores it as plain text', () => {
    const sealed = seal('secret value ₹', key)
    expect(sealed).not.toContain('secret')
    expect(open(sealed, key)).toBe('secret value ₹')
  })

  it('refuses another key', () => {
    expect(() => open(seal('x', key), 'b'.repeat(64))).toThrow()
  })
})
