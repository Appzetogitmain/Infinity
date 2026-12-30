import { describe, expect, it } from 'vitest'
import { hsServiceSchema, hsSettingsSchema, type HsItem, type HsZone } from '@contracts/home-services'
import { billOf, boxProblem, commissionOf, earnedLevel, isInside, nextTryAt, planUsesLeft, scoreOf, trainedLevel, withPlan } from '../home-services.rules'
import { pricedFor } from '../zones.service'

const settings = hsSettingsSchema.parse({})
const item = (serviceId: string, quantity: number, pricePaise = 10_000): HsItem => ({
  serviceId, quantity, pricePaise, name: serviceId, image: '', originalPricePaise: 0, options: [], categoryId: 'c', planQuantity: 0,
})

describe('zones', () => {
  // An L, so a point can be inside its box but outside the zone.
  const zone = [[0, 0], [0, 4], [2, 4], [2, 2], [4, 2], [4, 0]].map(([latitude = 0, longitude = 0]) => ({ latitude, longitude }))
  it('knows what lies inside the corners', () => {
    expect(isInside({ latitude: 1, longitude: 1 }, zone)).toBe(true)
    expect(isInside({ latitude: 1, longitude: 3 }, zone)).toBe(true)
    expect(isInside({ latitude: 3, longitude: 3 }, zone)).toBe(false)
    expect(isInside({ latitude: 5, longitude: 1 }, zone)).toBe(false)
  })
  it('has its own prices for a service and its options', () => {
    const id = '01a2bbf6-f269-73aa-93d3-88474c53a8e1'
    const option = { id: 'big', title: 'Big', group: '', description: '', image: '', pricePaise: 500, isActive: true }
    const service = hsServiceSchema.parse({
      id, categoryId: id, groupId: null, name: 'Fan', description: '', image: '', pricePaise: 100, originalPricePaise: 200, durationMinutes: 0, includes: [], isActive: true, isPopular: false,
      sortOrder: 0, ratingSum: 0, ratingCount: 0, details: { options: [option] },
    })
    const prices = { [id]: 300, [`${id}:big`]: 700 }
    const there = pricedFor(service, { prices } as unknown as HsZone)
    expect([there.pricePaise, there.originalPricePaise, there.details.options[0]?.pricePaise]).toEqual([300, 0, 700])
    expect(pricedFor(service, null)).toBe(service)
  })
})

describe('plans', () => {
  const plan = { freeServiceIds: ['fan', 'tap'], usesEach: 2 }
  it('counts what is left and pays only for that', () => {
    const left = planUsesLeft(plan, [{ serviceId: 'fan', planQuantity: 1 }])
    expect([...left]).toEqual([['fan', 1], ['tap', 2]])
    const items = withPlan([item('fan', 3), item('fan', 1), item('sofa', 1)], left)
    expect(items.map((i) => i.planQuantity)).toEqual([1, 0, 0])
  })
  it('takes the free services and the visit off the bill, and the coupon off the rest', () => {
    const items = [{ ...item('fan', 2), planQuantity: 1 }]
    const coupon = { code: 'TEN', percent: 10, flatPaise: 0, maxDiscountPaise: 0 }
    const bill = billOf(items, settings, coupon, false, true)
    expect([bill.planPaise, bill.discountPaise, bill.visitFeePaise, bill.totalPaise]).toEqual([10_000, 1_000, 0, 9_000])
  })
})

describe('levels and training', () => {
  it('uses the commission of the level only when levels are on', () => {
    expect(commissionOf(settings, 1)).toBe(settings.commissionPercent)
    expect([1, 2, 3].map((level) => commissionOf({ ...settings, levelsEnabled: true }, level))).toEqual([10, 15, 20])
  })
  it('gives the best level that was reached', () => {
    expect(earnedLevel(settings, 60, 4.8)).toBe(1)
    expect(earnedLevel(settings, 60, 4.5)).toBe(2)
    expect(earnedLevel(settings, 2, 5)).toBe(3)
  })
  it('scores a test, where a missing answer is wrong', () => {
    const questions = [{ id: 'a', answer: 0 }, { id: 'b', answer: 1 }, { id: 'c', answer: 2 }]
    expect(scoreOf(questions, [{ id: 'a', option: 0 }, { id: 'b', option: 0 }])).toBe(33)
    expect([90, 60, 20].map((score) => trainedLevel(score, 50))).toEqual([1, 2, 3])
  })
  it('allows another test after a day', () => {
    const last = new Date('2026-12-28T10:00:00Z')
    expect(nextTryAt(last, last.getTime() + 3_600_000)?.toISOString()).toBe('2026-12-29T10:00:00.000Z')
    expect(nextTryAt(last, last.getTime() + 86_400_000)).toBeUndefined()
    expect(nextTryAt(null)).toBeUndefined()
  })
})

describe('category boxes', () => {
  const plain = (id: string) => ({ id, holds: 0 })
  it('take categories that are still there', () => {
    expect(boxProblem(['a', 'b'], [plain('a'), plain('b')])).toBeUndefined()
    expect(boxProblem(['a'], [plain('a')], 'box')).toBeUndefined()
    expect(boxProblem(['a', 'gone'], [plain('a')])).toMatch(/no longer there/)
  })
  it('are never empty, inside another box or inside themselves', () => {
    expect(boxProblem([], [])).toMatch(/at least one/)
    expect(boxProblem(['a'], [{ id: 'a', holds: 2 }])).toMatch(/inside a box/)
    expect(boxProblem(['box'], [plain('box')], 'box')).toMatch(/inside a box/)
  })
})
