import { beforeEach, describe, expect, it, vi } from 'vitest'
import { learnerSchema } from '@contracts/fitness'
import { sessionInputSchema } from '@contracts/fitness/partner'
import { bookSlotSchema, resourceInputSchema } from '@contracts/fitness/resources'
import { db } from '@/config/database'
import { forClass, takeResources } from '../resources.service'
import { startOfDay } from '../rules'
import { ageProblem, clash, daysSpan, slotsOf } from '../slots'

vi.mock('@/config/database', () => ({
  db: {
    fitnessResource: { findMany: vi.fn(), findFirst: vi.fn() }, fitnessResourceUse: { findMany: vi.fn() }, fitnessClosure: { findMany: vi.fn() }, $queryRaw: vi.fn(),
  },
}))
beforeEach(() => void vi.clearAllMocks())

const id = '0190a0b0-0000-7000-8000-000000000001'
const day = '2027-01-05' // a Tuesday
const at = (time: string) => new Date(`${day}T${time}:00+05:30`)
const span = (from: string, to: string) => ({ startsAt: at(from), endsAt: at(to) })
const court = {
  openTime: '06:00', closeTime: '10:00', days: [2], slotMinutes: 60, gapMinutes: 0, pricePaise: 35_000, peakPricePaise: 50_000, peakFrom: '08:00', peakTo: '09:00',
}
const free = (slots: { isFree: boolean }[]) => slots.map(({ isFree }) => (isFree ? 'x' : '-')).join('')
const early = startOfDay(day)

describe('the hours of a court', () => {
  it('fill the opening time, with the peak price in between', () => {
    expect(slotsOf(court, day, [], [], early).map(({ startsAt, pricePaise }) => [startsAt, pricePaise])).toEqual([
      [at('06:00').toISOString(), 35_000], [at('07:00').toISOString(), 35_000], [at('08:00').toISOString(), 50_000], [at('09:00').toISOString(), 35_000],
    ])
  })
  it('leave the time to change over, and never run past closing', () => {
    expect(slotsOf({ ...court, gapMinutes: 10 }, day, [], [], early).map(({ startsAt }) => startsAt)).toEqual(['06:00', '07:10', '08:20'].map((time) => at(time).toISOString()))
  })
  it('are none on a day it does not open', () => {
    expect(slotsOf({ ...court, days: [1, 3] }, day, [], [], early)).toEqual([])
  })
  it('are taken by a booking, a closure and the clock', () => {
    expect(free(slotsOf(court, day, [span('07:00', '08:00')], [], early))).toBe('x-xx')
    expect(free(slotsOf(court, day, [span('07:30', '08:30')], [], early))).toBe('x--x')
    expect(free(slotsOf(court, day, [], [daysSpan(day, day)], early))).toBe('----')
    expect(free(slotsOf(court, day, [], [], at('07:00')))).toBe('--xx')
  })
  it('of a trainer keep the travel time free on both sides', () => {
    expect(clash(span('06:00', '07:00'), span('07:00', '08:00'))).toBe(false)
    expect(clash(span('06:00', '07:00'), span('07:20', '08:00'), 30)).toBe(true)
    expect(clash(span('07:20', '08:00'), span('06:00', '07:00'), 30)).toBe(true)
    expect(clash(span('06:00', '07:00'), span('07:30', '08:00'), 30)).toBe(false)
  })
})

describe('taking a court', () => {
  const half = { id: 'a', parentId: 'full', name: 'Half A', gapMinutes: 0 }
  const whole = { id: 'full', parentId: null, name: 'Full turf', gapMinutes: 0 }
  const taken = (uses: object[], closed: object[] = []) => {
    vi.mocked(db.fitnessResource.findMany).mockResolvedValue([{ id: 'full' }, { id: 'a' }] as never)
    vi.mocked(db.fitnessResourceUse.findMany).mockResolvedValue(uses as never)
    vi.mocked(db.fitnessClosure.findMany).mockResolvedValue(closed as never)
  }
  it('looks at the whole for a half, and at the halves for the whole', async () => {
    taken([])
    await takeResources(db as never, [half], [span('06:00', '07:00')])
    await takeResources(db as never, [whole], [span('06:00', '07:00')])
    const asked = vi.mocked(db.fitnessResourceUse.findMany).mock.calls.map(([query]) => query!.where!.resource)
    expect(asked).toEqual([{ OR: [{ id: 'a' }, { parentId: 'a' }, { id: 'full' }] }, { OR: [{ id: 'full' }, { parentId: 'full' }] }])
  })
  it('is refused when one of the weeks is taken or closed', async () => {
    const next = { startsAt: new Date(at('06:00').getTime() + 7 * 86_400_000), endsAt: new Date(at('07:00').getTime() + 7 * 86_400_000) }
    taken([{ ...next, session: { name: 'Cricket batch' } }])
    await expect(takeResources(db as never, [whole], [span('06:00', '07:00'), next])).rejects.toMatchObject({ code: 'NOT_FREE', message: expect.stringContaining('Cricket batch') })
    taken([], [daysSpan(day, day)])
    await expect(takeResources(db as never, [whole], [span('06:00', '07:00')])).rejects.toMatchObject({ code: 'NOT_FREE' })
  })
  it('gives children only to a trainer who is approved for them', async () => {
    vi.mocked(db.fitnessResource.findFirst).mockResolvedValue({ id: 't', childSafe: false } as never)
    await expect(forClass('v', 't', null, 8)).rejects.toMatchObject({ fieldErrors: { trainerId: expect.any(String) } })
    await expect(forClass('v', 't', null, null)).resolves.toHaveLength(1)
    vi.mocked(db.fitnessResource.findFirst).mockResolvedValue({ id: 't', childSafe: true } as never)
    await expect(forClass('v', 't', null, 8)).resolves.toHaveLength(1)
  })
})

describe('who can take part', () => {
  it('is an adult unless the class says otherwise', () => {
    expect(ageProblem(17, { minAge: null, maxAge: null })).toContain('18')
    expect(ageProblem(18, { minAge: null, maxAge: null })).toBe('')
    expect(['5', '6', '12', '13'].map((age) => ageProblem(Number(age), { minAge: 6, maxAge: 12 }) === '')).toEqual([false, true, true, false])
  })
  it('needs a guardian for a child', () => {
    expect(learnerSchema.safeParse({ name: 'Aarav', age: 9 }).success).toBe(false)
    expect(learnerSchema.safeParse({ name: 'Aarav', age: 9, guardianName: 'Asha Rao', guardianPhone: '9000000002' }).success).toBe(true)
    expect(learnerSchema.safeParse({ name: 'Ravi', age: 30 }).success).toBe(true)
  })
})

describe('what a partner may send', () => {
  const swim = {
    name: 'Kids swimming', category: 'swimming', trainerName: 'Dev', startsAt: '2027-01-05T01:00:00Z', lengthMinutes: 45, pricePaise: 0, capacity: 12,
    minAge: 6, maxAge: 12, coaches: 2, learnersPerCoach: 6, safety: 'Lifeguard Ramesh', trainerId: id,
  }
  const ok = (more: object) => sessionInputSchema.safeParse({ ...swim, ...more }).success
  it('is a swimming class with a lifeguard and no more learners than the coaches can teach', () => {
    expect(ok({})).toBe(true)
    for (const wrong of [{ capacity: 13 }, { safety: '' }, { coaches: 0 }, { trainerId: null }, { maxAge: 5 }, { onlineUrl: 'https://meet.example.com/x' }]) {
      expect(ok(wrong), JSON.stringify(wrong)).toBe(false)
    }
    expect(ok({ category: 'yoga', minAge: null, maxAge: null, onlineUrl: 'https://meet.example.com/x' })).toBe(true)
    expect(ok({ category: 'yoga', minAge: null, maxAge: null, onlineUrl: 'http://meet.example.com/x' })).toBe(false)
  })
  it('is a court with an order of times, or a trainer with a certificate', () => {
    const space = { kind: 'space', name: 'Court 1', skills: ['Badminton'], pricePaise: 35_000, openTime: '06:00', closeTime: '22:00', days: [1] }
    const fits = (more: object) => resourceInputSchema.safeParse({ ...space, ...more }).success
    expect(fits({})).toBe(true)
    for (const wrong of [{ closeTime: '05:00' }, { peakFrom: '18:00' }, { peakFrom: '18:00', peakTo: '21:00' }, { skills: ['Strength'] }, { kind: 'trainer', skills: ['Strength'] }]) {
      expect(fits(wrong), JSON.stringify(wrong)).toBe(false)
    }
    expect(fits({ kind: 'trainer', skills: ['Strength'], certificate: 'ACE 12345' })).toBe(true)
    expect(bookSlotSchema.safeParse({ resourceId: id, startsAt: '2027-01-05T01:00:00Z', expectedTotalPaise: 1, cautionRead: false }).success).toBe(false)
  })
})
