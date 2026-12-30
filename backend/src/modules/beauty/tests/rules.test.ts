import { describe, expect, it } from 'vitest'
import { beautyBannersSchema, buySchema, bookVisitSchema, chairInputSchema, courseInputSchema, planInputSchema, closeBillSchema, patchTestSchema, salonStepSchema, serviceInputSchema } from '@contracts/beauty'
import { assertTransition, defineOrderFlow } from '@/core/orders/order-flow'
import { beautyFlow, customerCanCancel, flowFrom } from '../beauty.flow'
import { photoEnding } from '../photos'
import { HOME, planVisit, takenBy } from '../planner.service'
import { advanceOf, allergyMatches, bestOffer, canServe, choiceOf, fromPrice, judgeCoupon, lateFee, medicalWord, placesFor, priceOf, priceWithPlan, settle, settleProducts, shareValue, withdrawalBefore, withoutClinicWords, workOf } from '../rules'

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
  it('keeps the advance of a wedding when that is more than the fee', () => {
    const late = new Date('2026-12-28T06:00:01Z')
    expect(lateFee({ ...terms, paidPaise: 40_000, advancePaise: 40_000 }, late)).toBe(40_000)
    expect(lateFee({ ...terms, advancePaise: 10_000 }, late)).toBe(25_000)
    expect(advanceOf([{ pricePaise: 100_000, advanceBps: 3_000 }, { pricePaise: 50_000, advanceBps: 0 }])).toBe(30_000)
  })
  it('splits the price of a package over its visits without losing a paisa', () => {
    expect(shareValue(100, [1, 1, 1])).toEqual([33, 34, 33])
    expect(shareValue(90_000, [50_000, 50_000, 0])).toEqual([45_000, 45_000, 0])
    expect(shareValue(100, [0, 0]).reduce((a, b) => a + b)).toBe(100)
  })
  it('lets a package pay the service and a membership lower the rest', () => {
    expect(priceWithPlan(110_000, 90_000, true, 0)).toBe(20_000)
    expect(priceWithPlan(110_000, 90_000, true, 1_000)).toBe(18_000)
    expect(priceWithPlan(110_000, 90_000, false, 1_000)).toBe(99_000)
  })
  it('takes no commission on the travel charge', () => {
    expect(settle(110_000, 110_000, 1_000, 10_000)).toMatchObject({ commissionPaise: 10_000, salonPaise: 100_000 })
  })
  it('gives the salon its whole price when a delivery partner took the cash', () => {
    // 1,000 of products and 50 of delivery, 10% commission on the products only.
    expect(settleProducts(105_000, 0, 1_000, 5_000, true)).toMatchObject({ collectPaise: 105_000, commissionPaise: 10_000, salonPaise: 90_000 })
    expect(settleProducts(105_000, 105_000, 1_000, 5_000, true)).toMatchObject({ collectPaise: 0, salonPaise: 90_000 })
    // The salon brought it itself: it has the cash and keeps the delivery charge.
    expect(settleProducts(105_000, 0, 1_000, 5_000, false)).toMatchObject({ collectPaise: 105_000, salonPaise: -10_000 })
    expect(settleProducts(105_000, 105_000, 1_000, 5_000, false)).toMatchObject({ salonPaise: 95_000 })
  })
  it('lets the platform pay a coupon, not the salon', () => {
    // 1,000 of services, 200 off, 10% commission on the full price. The salon gets 900 in both cases.
    expect(settle(80_000, 80_000, 1_000, 0, 20_000)).toMatchObject({ collectPaise: 0, commissionPaise: 10_000, salonPaise: 90_000 })
    expect(settle(80_000, 0, 1_000, 0, 20_000)).toMatchObject({ collectPaise: 80_000, salonPaise: 10_000 })
    expect(settle(0, 0, 1_000, 0, 100_000)).toMatchObject({ collectPaise: 0, refundPaise: 0, salonPaise: 90_000 })
    expect(settleProducts(85_000, 0, 1_000, 5_000, true, 20_000)).toMatchObject({ collectPaise: 85_000, salonPaise: 90_000 })
  })
  it('settles a visit paid online, at the salon, and one that became cheaper', () => {
    expect(settle(100_000, 100_000, 1_000)).toEqual({ collectPaise: 0, refundPaise: 0, commissionPaise: 10_000, salonPaise: 90_000 })
    expect(settle(100_000, 0, 1_000)).toEqual({ collectPaise: 100_000, refundPaise: 0, commissionPaise: 10_000, salonPaise: -10_000 })
    expect(settle(80_000, 100_000, 0)).toEqual({ collectPaise: 0, refundPaise: 20_000, commissionPaise: 0, salonPaise: 80_000 })
  })
})

describe('coupons', () => {
  const now = new Date('2026-12-30T10:00:00Z')
  const coupon = {
    salonId: null, usedFor: 'all', discountType: 'percent', percentBps: 2_000, flatPaise: 0, maxDiscountPaise: 0, minOrderPaise: 0, isFirstOrderOnly: false,
    usageLimit: null, perUserLimit: null, startsAt: null, endsAt: null, isActive: true,
  }
  const use = { salonId: 'a', usedFor: 'visit' as const, amountPaise: 100_050, previousOrders: 0, timesUsed: 0, everyUse: 0 }
  const off = (change: object, other: object = {}) => judgeCoupon({ ...coupon, ...change }, { ...use, ...other }, now).discountPaise

  it('gives whole rupees, at most the limit and at most the price', () => {
    expect(off({})).toBe(20_000)
    expect(off({ maxDiscountPaise: 15_000 })).toBe(15_000)
    expect(off({ discountType: 'flat', flatPaise: 500_000 })).toBe(100_000)
  })
  it('refuses with a reason', () => {
    expect(judgeCoupon(null, use, now).message).toContain('does not exist')
    const refused: [object, object?][] = [
      [{ isActive: false }], [{ endsAt: now }], [{ startsAt: new Date(now.getTime() + 1) }], [{ salonId: 'b' }], [{ usedFor: 'product' }],
      [{ minOrderPaise: 100_051 }], [{ isFirstOrderOnly: true }, { previousOrders: 1 }], [{ perUserLimit: 1 }, { timesUsed: 1 }],
      [{ usageLimit: 5 }, { everyUse: 5 }],
    ]
    for (const [change, other] of refused) {
      const answer = judgeCoupon({ ...coupon, ...change }, { ...use, ...other }, now)
      expect(answer.discountPaise).toBe(0)
      expect(answer.message).not.toBe('')
    }
  })
})

describe('payout requests', () => {
  it('are approved before they are paid, and never answered twice', () => {
    expect(withdrawalBefore('approved')).toEqual(['requested'])
    expect(withdrawalBefore('paid')).toEqual(['approved'])
    expect(withdrawalBefore('rejected')).not.toContain('paid')
  })
})

describe('a visit at home', () => {
  const HOUR = 3_600_000
  const work = { minutes: 60, gapMinutes: 0, finishMinutes: 0, cleanupMinutes: 0, isGapFree: false }
  const open = [{ start: 0, end: 10 * HOUR }]
  const places = [{ id: HOME, open, busy: [] }]
  const asha = { id: 'asha', open, busy: [{ start: 2 * HOUR, end: 3 * HOUR }] }
  const ravi = { id: 'ravi', open, busy: [] }

  it('is done by one person, who can do everything', () => {
    // Asha is free for the first service only, so Ravi does both.
    const placed = planVisit([{ work, people: [asha, ravi], places }, { work, people: [asha, ravi], places }], HOUR, true)!
    expect(placed.map(({ personId }) => personId)).toEqual(['ravi', 'ravi'])
    expect(planVisit([{ work, people: [asha], places }, { work, people: [ravi], places }], 5 * HOUR, true)).toBeNull()
  })
  it('takes the way there and back, and no chair', () => {
    const placed = planVisit([{ work, people: [ravi], places }, { work, people: [ravi], places }], HOUR, true)!
    expect(takenBy(placed, 30)).toEqual([{ resourceId: 'ravi', start: HOUR / 2, end: 3.5 * HOUR }])
  })
})

describe('safety', () => {
  it('lets a clinic say laser, but not promise to heal', () => {
    expect(medicalWord(withoutClinicWords('Laser hair removal'))).toBeUndefined()
    expect(medicalWord(withoutClinicWords('Laser that heals acne'))).toBeTruthy()
    expect(placesFor('laser', [{ kind: 'chair' }])).toEqual([])
  })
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
  it('needs an address for a visit at home', () => {
    expect(bookVisitSchema.safeParse({ ...visit, place: 'home' }).success).toBe(false)
    const address = { line: '1 Test Road', city: 'Indore', pincode: '452001', location: { latitude: 22.7, longitude: 75.8 } }
    expect(bookVisitSchema.safeParse({ ...visit, place: 'home', address }).success).toBe(true)
  })
  it('checks packages, courses and orders', () => {
    const plan = { kind: 'package', name: 'Glow', pricePaise: 90_000, validDays: 90, sessions: [{ serviceId: id, optionId: 'a', count: 3 }] }
    expect(planInputSchema.safeParse(plan).success).toBe(true)
    expect(planInputSchema.safeParse({ ...plan, discountBps: 500 }).success).toBe(false)
    expect(planInputSchema.safeParse({ ...plan, sessions: [...plan.sessions, ...plan.sessions] }).success).toBe(false)
    const course = { name: 'Makeup basics', startDate: '2027-02-01', endDate: '2027-01-01', seats: 10, pricePaise: 0 }
    expect(courseInputSchema.safeParse(course).success).toBe(false)
    const line = { productId: id, quantity: 1 }
    const order = { kind: 'product', salonId: id, expectedTotalPaise: 100, payBy: 'salon', lines: [line] }
    expect(buySchema.safeParse(order).success).toBe(true)
    expect(buySchema.safeParse({ ...order, lines: [line, line] }).success).toBe(false)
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

describe('offers and banners', () => {
  const services = [{ id: 's', options: [{ id: 'a', pricePaise: 90_000 }] }]
  const sessions = [{ serviceId: 's', optionId: 'a', count: 5 }]
  it('says the most that a package saves, never rounded up', () => {
    expect(bestOffer([], services)).toBe(0)
    expect(bestOffer([{ pricePaise: 380_000, discountBps: 0, sessions }], services)).toBe(1_500) // 15.55%
    expect(bestOffer([{ pricePaise: 500_000, discountBps: 1_000, sessions }], services)).toBe(1_000)
    expect(bestOffer([{ pricePaise: 1, discountBps: 0, sessions: [...sessions, { serviceId: 'gone', optionId: 'a', count: 1 }] }], services)).toBe(0)
  })
  it('a banner has a picture and opens something that exists', () => {
    const banner = { id: '01a2bb6f-558d-73ed-b1a2-1e1b09771f30', image: 'https://example.com/a.jpg' }
    expect(beautyBannersSchema.safeParse([banner]).success).toBe(true)
    expect(beautyBannersSchema.safeParse([banner, banner]).success).toBe(false)
    expect(beautyBannersSchema.safeParse([{ ...banner, image: '' }]).success).toBe(false)
    expect(beautyBannersSchema.safeParse([{ ...banner, linkType: 'category', linkValue: 'spa' }]).success).toBe(true)
    expect(beautyBannersSchema.safeParse([{ ...banner, linkType: 'category', linkValue: 'food' }]).success).toBe(false)
    expect(beautyBannersSchema.safeParse([{ ...banner, linkType: 'salon', linkValue: '' }]).success).toBe(false)
  })
})

describe('photos', () => {
  const bytes = (text: string) => Uint8Array.from(text, (one) => one.charCodeAt(0))
  it('go by their bytes, not by their name', () => {
    expect(photoEnding(bytes('\xff\xd8\xff\xe0'))).toBe('.jpg')
    expect(photoEnding(bytes('\x89PNG\r\n\x1a\n....'))).toBe('.png')
    expect(photoEnding(bytes('RIFF....WEBPVP8 '))).toBe('.webp')
    expect(photoEnding(bytes('<svg onload="x">'))).toBeUndefined()
    expect(photoEnding(bytes(''))).toBeUndefined()
  })
})
