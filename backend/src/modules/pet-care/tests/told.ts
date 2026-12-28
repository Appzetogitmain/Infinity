import { afterEach, beforeEach, expect, vi } from 'vitest'
import { pushNotice } from '@/core/notifications/push'

/**
 * What the customers were told, in order. For test files that put `vi.fn()` in the place of `pushNotice`.
 * Importing it also checks every message of every test in that file: a locked phone shows it to everybody.
 */
const messages = () => vi.mocked(pushNotice).mock.calls.map(([to, notice]) => ({ to, ...notice }))
/** The titles, all of them or only those about one thing. */
export const told = (id?: string) => messages().filter(({ key }) => !id || key === `pet-care:${id}`).map(({ title }) => title)
export const lastBody = () => messages().at(-1)?.body

const isPrivate = /Bruno|asha|ravi|mira|noor|Neha|Meera|Verma|Indore|₹|\d{4}|undefined|null/i
beforeEach(() => void vi.mocked(pushNotice).mockClear())
afterEach(() => {
  for (const { to, key, title, body } of messages()) {
    expect(to).toHaveLength(1)
    expect(to[0]).toBeTruthy()
    expect(key).toMatch(/^pet-care:[0-9a-f-]{36}$/)
    expect(`${title} ${body}`).not.toMatch(isPrivate)
    expect(title.length && body.length).toBeGreaterThan(0)
  }
})
