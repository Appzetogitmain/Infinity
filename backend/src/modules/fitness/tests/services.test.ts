import { beforeEach, describe, expect, it, vi } from 'vitest'
import { noRules, planRulesSchema } from '@contracts/fitness'
import { can, dashboardFor, groupOf, permissions, serviceIds, serviceKinds, serviceOf, setupInputSchema, suggestedServices, type ServiceId } from '@contracts/fitness/services'
import { db } from '@/config/database'
import { packageProblem } from '../credits'
import { datesOf } from '../batches.service'
import { coversKind } from '../offline'
import { discountOf, packageEarned, packageRefund, visitProblem } from '../rules'
import { mustSell } from '../services.service'
import { accessTo } from '../staff.service'

vi.mock('@/core/audit/audit', () => ({ recordAudit: vi.fn() }))
vi.mock('@/config/redis', () => ({ redis: {} }))
vi.mock('@/config/database', () => ({ db: { fitnessVenue: { findUnique: vi.fn() }, fitnessStaff: { findFirst: vi.fn() }, fitnessService: { findFirst: vi.fn() } } }))
beforeEach(() => void vi.clearAllMocks())

const unique = (list: readonly string[]) => new Set(list).size === list.length

describe('the 16 services', () => {
  it('each have their own kinds of class or hour, and no kind belongs to two', () => {
    const kinds = serviceIds.flatMap((id) => serviceKinds[id])
    expect(serviceIds).toHaveLength(16)
    expect(unique(kinds)).toBe(true)
    for (const id of serviceIds) expect(serviceKinds[id].map(serviceOf)).toEqual(serviceKinds[id].map(() => id))
  })
  it('can all be chosen by every business: the type only suggests some', () => {
    for (const list of Object.values(suggestedServices)) expect(list.every((id) => serviceIds.includes(id))).toBe(true)
    const all = { services: [...serviceIds], workplace: 'both', travelKm: 10 }
    expect(setupInputSchema.safeParse(all).success).toBe(true)
    expect(setupInputSchema.safeParse({ services: [] }).success).toBe(false)
    expect(setupInputSchema.safeParse({ services: ['home_training'] }).success).toBe(false)
    expect(setupInputSchema.safeParse({ ...all, travelKm: 0 }).success).toBe(false)
  })
})

describe('the dashboard', () => {
  it('has the five tabs of the all-in-one business when everything is chosen, and nothing twice', () => {
    const { tabs, cards, actions, menu } = dashboardFor(serviceIds)
    expect(tabs).toEqual(['home', 'calendar', 'door', 'members', 'more'])
    for (const list of [tabs, cards, actions, menu]) expect(unique(list)).toBe(true)
    expect(cards).toHaveLength(10)
    expect(menu).toEqual(expect.arrayContaining(['plans', 'batches', 'offers', 'resources', 'staff', 'progress', 'offline', 'coupons', 'earnings', 'reports', 'services']))
  })
  it.each<[string, ServiceId[], string[]]>([
    ['a gym with classes', ['gym_membership', 'yoga'], ['home', 'classes', 'door', 'members', 'more']],
    ['a studio', ['yoga', 'pilates'], ['home', 'classes', 'door', 'bookings', 'more']],
    ['a court', ['sports_facility'], ['home', 'calendar', 'door', 'bookings', 'more']],
    ['a coach', ['personal_training', 'home_training'], ['home', 'calendar', 'sessions', 'clients', 'more']],
  ])('of %s has its own tabs', (_, services, tabs) => expect(dashboardFor(services).tabs).toEqual(tabs))

  it('of a court has no tools for classes and memberships', () => {
    const { cards, menu, actions } = dashboardFor(['sports_facility'])
    for (const id of ['members', 'classes', 'expiring', 'home_visits']) expect(cards).not.toContain(id)
    for (const id of ['plans', 'batches', 'offers', 'progress']) expect(menu).not.toContain(id)
    expect(actions).not.toContain('new_class')
  })
  it('works for every single service and every pair of them', () => {
    for (const a of serviceIds) {
      for (const b of serviceIds) {
        const { tabs, cards, menu, actions } = dashboardFor([a, b])
        expect(tabs).toHaveLength(5)
        for (const list of [tabs, cards, menu, actions]) expect(unique(list)).toBe(true)
        expect(cards.includes('members')).toBe([a, b].some((id) => groupOf(id) === 'membership'))
      }
    }
  })
  it('follows the order of the owner, but never hides requests that wait', () => {
    expect(dashboardFor(serviceIds, 'owner', ['courts', 'revenue']).cards).toEqual(['requests', 'courts', 'revenue'])
  })
  it('shows no money to reception, and a card that was chosen does not change that', () => {
    const { cards, menu } = dashboardFor(serviceIds, 'receptionist', ['revenue', 'due', 'members'])
    expect(cards).toEqual(['requests', 'members'])
    for (const id of ['earnings', 'reports', 'progress', 'staff', 'services']) expect(menu).not.toContain(id)
  })
})

describe('roles', () => {
  it('allow only what the job needs', () => {
    expect(permissions.every((one) => can('owner', one))).toBe(true)
    expect([can('receptionist', 'coach'), can('receptionist', 'money'), can('trainer', 'sell'), can('accountant', 'desk'), can('manager', 'coach'), can('manager', 'own')]).toEqual(Array(6).fill(false))
  })
  it('are read from the database: a stranger or someone who was removed finds no venue', async () => {
    vi.mocked(db.fitnessVenue.findUnique).mockResolvedValue({ ownerId: 'asha' } as never)
    vi.mocked(db.fitnessStaff.findFirst).mockResolvedValue(null)
    expect(await accessTo({ id: 'asha', phone: '1' }, 'v')).toEqual({ role: 'owner', resourceId: null })
    expect(await accessTo({ id: 'ravi', phone: '2' }, 'v')).toBeUndefined()
    expect(vi.mocked(db.fitnessStaff.findFirst).mock.calls[0]![0]!.where).toEqual({ venueId: 'v', phone: '2', status: 'active' })
    vi.mocked(db.fitnessStaff.findFirst).mockResolvedValue({ role: 'trainer', resourceId: 't1' } as never)
    expect(await accessTo({ id: 'ravi', phone: '2' }, 'v')).toEqual({ role: 'trainer', resourceId: 't1' })
    // Nobody becomes an owner by a word in the staff table.
    vi.mocked(db.fitnessStaff.findFirst).mockResolvedValue({ role: 'owner' } as never)
    expect(await accessTo({ id: 'ravi', phone: '2' }, 'v')).toBeUndefined()
  })
})

it('a service that is off or not approved is not sold', async () => {
  vi.mocked(db.fitnessService.findFirst).mockResolvedValue(null)
  await expect(mustSell('v', 'yoga')).rejects.toMatchObject({ code: 'SERVICE_OFF' })
  expect(vi.mocked(db.fitnessService.findFirst).mock.calls[0]![0]!.where).toEqual({ venueId: 'v', service: 'yoga', isOn: true, approvalStatus: 'approved' })
})

describe('the rules of a plan', () => {
  const at = (time: string) => new Date(`2027-01-05T${time}:00+05:30`)
  const none = { today: 0, inAll: 0, hasSlot: false }
  it('count one visit a day, unless the plan says otherwise', () => {
    expect(visitProblem(noRules, none, at('09:00'))).toBe('')
    expect(visitProblem(noRules, { ...none, today: 1 }, at('09:00'))).toMatch('Already checked in')
    expect(visitProblem({ ...noRules, visitsPerDay: 0 }, { ...none, today: 9 }, at('09:00'))).toBe('')
  })
  it('keep to the hours in India, the visits in all, and the booked time', () => {
    const morning = planRulesSchema.parse({ accessFrom: '06:00', accessTo: '12:00' })
    expect([at('05:59'), at('06:00'), at('11:59'), at('12:00')].map((time) => visitProblem(morning, none, time) === '')).toEqual([false, true, true, false])
    expect(visitProblem({ ...noRules, totalVisits: 12 }, { ...none, inAll: 12 }, at('09:00'))).toMatch('All 12 visits')
    expect(visitProblem({ ...noRules, needsSlot: true }, none, at('09:00'))).toMatch('Book one first')
    expect(visitProblem({ ...noRules, needsSlot: true }, { ...none, hasSlot: true }, at('09:00'))).toBe('')
  })
  it('say which classes a membership pays for', () => {
    const only = { includesClasses: true, rules: { rules: { services: ['yoga', 'zumba'] } } }
    expect(['yoga', 'zumba', 'pilates', 'gym_slot'].map((kind) => coversKind(only, kind))).toEqual([true, true, false, true])
    expect(coversKind({ includesClasses: true }, 'pilates')).toBe(true)
    expect(coversKind({ includesClasses: false }, 'yoga')).toBe(false)
  })
})

describe('a package', () => {
  const row = { status: 'active', service: 'personal_training', batchId: null, startDay: '2027-01-01', endDay: '2027-02-14', sessions: 12, used: 7 }
  it('pays for its own service, in its time, while sessions are left', () => {
    expect(packageProblem(row, 'personal_training', '2027-02-14')).toBe('')
    expect(packageProblem(row, 'yoga', '2027-01-05')).toMatch('another service')
    expect(packageProblem(row, 'personal_training', '2027-02-15')).toMatch('until')
    expect(packageProblem({ ...row, used: 12 }, 'personal_training', '2027-01-05')).toMatch('All sessions')
    expect(packageProblem({ ...row, batchId: 'b' }, 'personal_training', '2027-01-05')).not.toBe('')
    expect(packageProblem({ ...row, status: 'cancelled' }, 'personal_training', '2027-01-05')).not.toBe('')
  })
  it('is earned session by session, and in full when it ends', () => {
    const sold = { totalPaise: 499_900, refundPaise: 0, sessions: 12, status: 'active' }
    expect(packageEarned({ ...sold, done: 0 })).toBe(0)
    expect(packageEarned({ ...sold, done: 5 })).toBe(208_291)
    expect(packageEarned({ ...sold, done: 99 })).toBe(499_900)
    expect(packageEarned({ ...sold, done: 5, status: 'expired' })).toBe(499_900)
    expect(packageEarned({ ...sold, done: 5, status: 'cancelled', refundPaise: 291_608 })).toBe(208_292)
  })
  it('goes back in full before it is used, and by the unused sessions when the venue ends it', () => {
    const sold = { totalPaise: 250_000, refundPaise: 0, sessions: 20 }
    expect(packageRefund({ ...sold, used: 0 }, false)).toBe(250_000)
    expect(packageRefund({ ...sold, used: 1 }, false)).toBe(0)
    expect(packageRefund({ ...sold, used: 5 }, true)).toBe(187_500)
    // What was given back for a cancelled date is not given twice.
    expect(packageRefund({ ...sold, refundPaise: 100_000, used: 5 }, true)).toBe(150_000)
  })
})

it('a coupon never takes more than its limit or the price', () => {
  expect(discountOf({ percentBps: 2_000, amountPaise: 0 }, 249_900)).toBe(49_980)
  expect(discountOf({ percentBps: 5_000, amountPaise: 30_000 }, 249_900)).toBe(30_000)
  expect(discountOf({ percentBps: 0, amountPaise: 50_000 }, 20_000)).toBe(20_000)
})

it('a batch has every chosen weekday, without the closed days', () => {
  const dates = datesOf({ fromDay: '2027-01-04', toDay: '2027-01-29', days: [1, 2, 3, 4, 5], time: '06:00', lengthMinutes: 60 }, [])
  expect(dates).toHaveLength(20)
  expect(dates[0]).toEqual({ startsAt: new Date('2027-01-04T06:00:00+05:30'), endsAt: new Date('2027-01-04T07:00:00+05:30') })
  expect(datesOf({ fromDay: '2027-01-04', toDay: '2027-01-29', days: [1, 2, 3, 4, 5], time: '06:00', lengthMinutes: 60 }, [{ from: '2027-01-14', to: '2027-01-15' }])).toHaveLength(18)
})
