import { describe, expect, it } from 'vitest'
import { riderCalls } from './calls'

const accepted = new Date('2026-12-25T10:00:00Z')
const after = (seconds: number) => accepted.getTime() + seconds * 1000

describe('asking delivery partners', () => {
  it('counts from the time the order was accepted', () => {
    const calls = riderCalls()
    expect(calls.askedAt('a', null)).toBeNull()
    expect(calls.askedAt('a', accepted)).toEqual(accepted)
  })

  it('lets the shop ask again once every 30 seconds', () => {
    const calls = riderCalls()
    expect(() => calls.resend('a', accepted, after(29))).toThrow('just asked')
    calls.resend('a', accepted, after(30))
    expect(calls.askedAt('a', accepted)).toEqual(new Date(after(30)))
    expect(() => calls.resend('a', accepted, after(59))).toThrow('just asked')
    // Another order has its own wait.
    calls.resend('b', accepted, after(31))
    calls.resend('a', accepted, after(60))
  })

  it('asks the others again when one gives it back, and remembers who did', () => {
    const calls = riderCalls()
    calls.giveBack('a', 'rider', after(5))
    expect(calls.askedAt('a', accepted)).toEqual(new Date(after(5)))
    expect(calls.hasGivenBack('a', 'rider')).toBe(true)
    expect(calls.hasGivenBack('a', 'other')).toBe(false)
    calls.resend('a', accepted, after(40))
    expect(calls.hasGivenBack('a', 'rider')).toBe(true)
  })

  it('forgets after a day', () => {
    const calls = riderCalls()
    calls.giveBack('a', 'rider', after(0))
    calls.resend('b', accepted, after(25 * 60 * 60))
    expect(calls.hasGivenBack('a', 'rider')).toBe(false)
  })
})
