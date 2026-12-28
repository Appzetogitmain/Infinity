import { describe, expect, it } from 'vitest'
import { bookVisitSchema, chairInputSchema, closeBillSchema, patchTestSchema, salonStepSchema, serviceInputSchema } from '@contracts/beauty'
import { assertTransition, defineOrderFlow } from '@/core/orders/order-flow'
import { beautyFlow, customerCanCancel, flowFrom } from '../beauty.flow'
import { allergyMatches, canServe, choiceOf, fromPrice, lateFee, medicalWord, placesFor, priceOf, settle, workOf } from '../rules'

const service = serviceInputSchema.parse({
  category: 'hair',
  name: 'Root colour',
  options: [
    { id: 'short', label: 'Short hair', pricePaise: 90_000, minutes: 45 },
    { id: 'long', label: 'Long hair', pricePaise: 140_000, minutes: 60 },
  ],
  addons: [{ id: 'wash', label: 'Wash', pricePaise: 20_000, minutes: 15 }],
  levelExtraPaise: { senior: 10_000 },
  gapMinutes: 30,
  finishMinutes: 20,
  isGapFree: true,
})

describe('the visit flow', () => {
  it('knows all its states', () => {
    expect(() => defineOrderFlow(beautyFlow)).not.toThrow()
    expect(flowFrom('confirmed').initial).toBe('confirmed')
  })
  it('goes from payment to the finished visit, one step at a time', () => {
    const path = ['awaiting_payment', 'requested', 'confirmed', 'checked_in', 'in_service', 'completed']
    path.slice(1).forEach((to, i) => expect(() => assertTransition(beautyFlow, path[i]!, to)).not.toThrow())
    expect(() => assertTransition(beautyFlow, 'confirmed', 'completed')).toThrow()
    expect(() => assertTransition(beautyFlow, 'in_service', 'cancelled')).toThrow()
  })
  it('lets the customer cancel only before the visit', () => {
    expect(customerCanCancel('confirmed')).toBe(true)
    expect(customerCanCancel('checked_in')).toBe(false)
    expect(customerCanCancel('completed')).toBe(false)
  })
})

describe('prices', () => {
  it('adds the extras and the experience', () => {
    const choice = choiceOf(service, 'short', ['wash'])!
    expect(priceOf(choice, service, 'junior')).toBe(110_000)
    expect(priceOf(choice, service, 'senior')).toBe(120_000)
    expect(priceOf(choice, service, 'expert')).toBe(110_000)
    expect(workOf(choice, service)).toEqual({ minutes: 60, gapMinutes: 30, finishMinutes: 20, cleanupMinutes: 0, isGapFree: true })
    expect(fromPrice(service.options)).toBe(90_000)
  })
  it('refuses a choice the salon took away', () => {
    expect(choiceOf(service, 'gone', [])).toBeUndefined()
    expect(choiceOf(service, 'short', ['gone'])).toBeUndefined()
  })
})

describe('places and people', () => {
  const places = [{ id: 'c', kind: 'chair' }, { id: 'r', kind: 'room' }]
  const ids = (...args: Parameters<typeof placesFor<(typeof places)[number]>>) => placesFor(...args).map(({ id }) => id)

  it('does spa only in a room, skin care in a room first, and the rest at a chair', () => {
    expect(ids('spa', places)).toEqual(['r'])
    expect(ids('spa', [places[0]!])).toEqual([])
    expect(ids('skin', places)).toEqual(['r', 'c'])
    for (const category of ['hair', 'hair_treatment', 'makeup', 'nails', 'grooming'] as const) expect(ids(category, places)).toEqual(['c'])
    expect(chairInputSchema.parse({ name: 'One' }).kind).toBe('chair')
  })
  it('keeps services for women out of a salon for men', () => {
    expect(canServe('men', 'women')).toBe(false)
    expect(canServe('men', 'men')).toBe(true)
    expect(canServe('men', 'all')).toBe(true)
    expect(canServe('all', 'women')).toBe(true)
  })
})

describe('money', () => {
  const startAt = new Date('2026-12-28T10:00:00Z')
  const terms = { totalPaise: 100_000, paidPaise: 100_000, startAt, freeCancelHours: 4, lateFeeBps: 2_500 }

  it('is free to cancel until the limit, and keeps a part after it', () => {
    expect(lateFee(terms, new Date('2026-12-28T06:00:00Z'))).toBe(0)
    expect(lateFee(terms, new Date('2026-12-28T06:00:01Z'))).toBe(25_000)
  })
  it('never keeps more than was paid', () => {
    expect(lateFee({ ...terms, paidPaise: 0 }, startAt)).toBe(0)
    expect(lateFee({ ...terms, paidPaise: 10_000 }, startAt)).toBe(10_000)
  })
  it('settles a visit paid online, at the salon, and one that became cheaper', () => {
    expect(settle(100_000, 100_000, 1_000)).toEqual({ collectPaise: 0, refundPaise: 0, commissionPaise: 10_000, salonPaise: 90_000 })
    expect(settle(100_000, 0, 1_000)).toEqual({ collectPaise: 100_000, refundPaise: 0, commissionPaise: 10_000, salonPaise: -10_000 })
    expect(settle(80_000, 100_000, 0)).toEqual({ collectPaise: 0, refundPaise: 20_000, commissionPaise: 0, salonPaise: 80_000 })
  })
})

describe('safety', () => {
  it('finds products that match an allergy', () => {
    expect(allergyMatches('Allergic to ammonia and latex', ['Ammonia colour', 'Aloe gel'])).toEqual(['Ammonia colour'])
    expect(allergyMatches('', ['Aloe gel'])).toEqual([])
    expect(allergyMatches('no allergy', ['Aloe gel'])).toEqual([])
  })
  it('refuses words that promise to heal', () => {
    expect(medicalWord('Acne treatment')).toBeTruthy()
    expect(medicalWord('Hair spa treatment', 'Soft and shiny hair')).toBeUndefined()
  })
  it('needs a reason to skip a patch test', () => {
    expect(patchTestSchema.safeParse({ result: 'exception' }).success).toBe(false)
    expect(patchTestSchema.safeParse({ result: 'exception', note: 'Tested last week' }).success).toBe(true)
  })
})

describe('what the apps send', () => {
  const id = '0198f0a0-0000-7000-8000-000000000001'
  const visit = {
    salonId: id, items: [{ serviceId: id, optionId: 'short' }], startAt: '2026-12-28T10:00:00.000Z', payBy: 'salon', expectedTotalPaise: 90_000,
  }
  it('needs an adult with a child', () => {
    expect(bookVisitSchema.safeParse({ ...visit, isForChild: true }).success).toBe(false)
    expect(bookVisitSchema.safeParse({ ...visit, isForChild: true, adultPresent: true }).success).toBe(true)
  })
  it('fills in what was left out', () => {
    expect(bookVisitSchema.parse(visit)).toMatchObject({ items: [{ addonIds: [], staffId: null }], health: { allergies: '' }, mayKeepNotes: false })
    expect(closeBillSchema.parse({})).toEqual({ paidBy: null, suggestedNextDate: null })
  })
  it('needs a reason to decline, and cannot complete a visit by a step', () => {
    expect(salonStepSchema.safeParse({ to: 'declined' }).success).toBe(false)
    expect(salonStepSchema.safeParse({ to: 'declined', reason: 'Fully booked' }).success).toBe(true)
    expect(salonStepSchema.safeParse({ to: 'completed' }).success).toBe(false)
  })
  it('refuses work after a waiting time that does not exist, and a combo of one', () => {
    const input = { category: 'hair', name: 'Cut', options: [{ id: 'a', label: 'Cut', pricePaise: 1, minutes: 30 }] }
    expect(serviceInputSchema.safeParse({ ...input, finishMinutes: 10 }).success).toBe(false)
    expect(serviceInputSchema.safeParse({ ...input, comboOf: [id] }).success).toBe(false)
    expect(serviceInputSchema.safeParse(input).success).toBe(true)
  })
})
