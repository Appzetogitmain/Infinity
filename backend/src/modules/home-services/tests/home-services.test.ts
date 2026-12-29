import { describe, expect, it } from 'vitest'
import { hsSettingsSchema, type HsItem } from '@contracts/home-services'
import { defineOrderFlow } from '@/core/orders/order-flow'
import { homeServicesFlow } from '../home-services.flow'
import { adminMayAssign, adminNext, billOf, customerMayCancel, earningOf, isOpenSlot, isServed, rewardOf, slotDays } from '../home-services.rules'

const settings = hsSettingsSchema.parse({})
// 10:00 on 28 December 2026 in India.
const now = new Date('2026-12-28T04:30:00.000Z')
const item = (pricePaise: number, quantity = 1, originalPricePaise = 0): HsItem => ({
  serviceId: '00000000-0000-4000-8000-000000000000',
  name: 'Fan repair',
  image: '',
  pricePaise,
  originalPricePaise,
  quantity,
  options: [],
  categoryId: 'electrical',
  planQuantity: 0,
})

describe('visit times', () => {
  it('starts after the lead time, on the clock of India', () => {
    const [today, tomorrow] = slotDays(settings, now)
    // Two hours after 10:00 is 12:00, which is 06:30 UTC.
    expect(today).toMatchObject({ date: '2026-12-28' })
    expect(today?.times[0]).toBe('2026-12-28T06:30:00.000Z')
    expect(tomorrow?.times[0]).toBe('2026-12-29T03:30:00.000Z')
    expect(tomorrow?.times).toHaveLength(10)
  })

  it('leaves out a day with no time left', () => {
    const [first] = slotDays(settings, new Date('2026-12-28T15:00:00.000Z'))
    expect(first?.date).toBe('2026-12-29')
  })

  it('accepts only an offered time', () => {
    expect(isOpenSlot(settings, '2026-12-28T06:30:00Z', now)).toBe(true)
    expect(isOpenSlot(settings, '2026-12-28T06:45:00Z', now)).toBe(false)
    expect(isOpenSlot(settings, '2026-12-28T05:30:00Z', now)).toBe(false)
  })
})

describe('bill', () => {
  it('adds the visit fee to a small booking', () => {
    expect(billOf([item(19900, 2, 24900)], settings)).toMatchObject({
      itemsPaise: 39800,
      savingsPaise: 10000,
      visitFeePaise: 4900,
      totalPaise: 44700,
    })
  })

  it('takes a coupon off the services, not off the visit fee', () => {
    const coupon = { code: 'SAVE10', percent: 10, flatPaise: 0, maxDiscountPaise: 1000 }
    expect(billOf([item(20000)], settings, coupon)).toMatchObject({ discountPaise: 1000, totalPaise: 23900 })
    const flat = { code: 'BIG', percent: 0, flatPaise: 99900, maxDiscountPaise: 0 }
    expect(billOf([item(20000)], settings, flat)).toMatchObject({ discountPaise: 20000, totalPaise: 4900 })
  })

  it('charges the visit for each category, and the fee for coming now', () => {
    const two = [item(20000), { ...item(20000), categoryId: 'plumbing' }]
    expect(billOf(two, settings)).toMatchObject({ visitFeePaise: 9800, totalPaise: 49800 })
    expect(billOf([item(49900)], settings, undefined, true)).toMatchObject({ instantFeePaise: 9900, totalPaise: 59800 })
  })

  it('gives the professional the work without our share', () => {
    expect(earningOf(10000, 20)).toBe(8000)
    expect(earningOf(9999, 20)).toBe(7999)
  })

  it('has no visit fee from the free amount', () => {
    expect(billOf([item(49900)], settings).totalPaise).toBe(49900)
  })
})

describe('rewards and cities', () => {
  it('gives back whole paise', () => {
    expect(rewardOf(19999, 5)).toBe(999)
    expect(rewardOf(19999, 0)).toBe(0)
  })

  it('serves every city until some are named', () => {
    expect(isServed([], 'Pune')).toBe(true)
    expect(isServed(['Indore'], ' indore ')).toBe(true)
    expect(isServed(['Indore'], 'Pune')).toBe(false)
  })
})

describe('statuses', () => {
  it('is a valid flow', () => {
    expect(() => defineOrderFlow(homeServicesFlow)).not.toThrow()
  })

  it('stops a customer from cancelling once the work started', () => {
    expect(customerMayCancel('on_the_way')).toBe(true)
    expect(customerMayCancel('in_progress')).toBe(false)
  })

  it('lets an admin only cancel an online booking that is not paid', () => {
    expect(adminNext('created', true)).toEqual(['cancelled_by_admin'])
    expect(adminMayAssign('created', true)).toBe(false)
    expect(adminNext('created', false)).toEqual(['confirmed', 'cancelled_by_admin'])
  })
})
