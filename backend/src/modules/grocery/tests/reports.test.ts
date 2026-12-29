import { describe, expect, it } from 'vitest'
import { dayRangeSchema, listGroceryOrdersSchema, type SalesSums } from '@contracts/grocery/reports'
import { computeBill, share } from '../pricing'
import { averageRating, dayRange, taxSplit, toStoreSales, totals } from '../totals'

const settings = {
  gstBps: 500,
  platformFeePaise: 500,
  platformFeeGstBps: 1800,
  delivery: { basePaise: 2_500, includedKm: 2, perKmPaise: 800, freeAbovePaise: 50_000 },
  cashLimitPaise: 0,
  maxQuantityPerItem: 20,
  maxRadiusKm: 10,
  unansweredMinutes: 15,
}

/** One delivered order as the report counts it, from the bill the customer really got. */
function sold(itemsPaise: number, km: number, commissionBps: number, units: number): SalesSums {
  const bill = computeBill(settings, itemsPaise, 0, km)
  return { orders: 1, units, ...bill, commissionPaise: share(itemsPaise, commissionBps) }
}

describe('days in India', () => {
  it('starts a day at midnight in India, 5:30 before UTC', () => {
    expect(dayRange({ from: '2026-12-24' })).toEqual({ gte: new Date('2026-12-23T18:30:00.000Z') })
  })

  it('counts the last day in, up to its last moment', () => {
    const { gte, lt } = dayRange({ from: '2026-12-24', to: '2026-12-24' })
    expect(lt).toEqual(new Date('2026-12-24T18:30:00.000Z'))
    expect(lt!.getTime() - gte!.getTime()).toBe(24 * 60 * 60_000)
    // 11:59 pm in India is inside, midnight is the next day.
    expect(new Date('2026-12-24T23:59:59+05:30') < lt!).toBe(true)
    expect(new Date('2026-12-25T00:00:00+05:30') < lt!).toBe(false)
  })

  it('has no limit on a side that is left out', () => {
    expect(dayRange({})).toEqual({})
    expect(dayRange({ to: '2026-01-31' })).toEqual({ lt: new Date('2026-01-31T18:30:00.000Z') })
  })

  it('refuses dates that do not exist or are the wrong way round', () => {
    expect(dayRangeSchema.safeParse({ from: '2026-02-28', to: '2026-03-01' }).success).toBe(true)
    expect(dayRangeSchema.safeParse({ from: '2026-02-31' }).success).toBe(false)
    expect(dayRangeSchema.safeParse({ from: '24-12-2026' }).success).toBe(false)
    expect(dayRangeSchema.safeParse({ from: '2026-12-25', to: '2026-12-24' }).success).toBe(false)
    expect(listGroceryOrdersSchema.safeParse({ list: 'refunded' }).success).toBe(false)
    expect(listGroceryOrdersSchema.parse({})).toEqual({ list: 'all' })
  })
})

describe('report totals', () => {
  const small = sold(20_000, 4, 1000, 3)
  const large = sold(60_000, 1, 1550, 9)

  it('counts one order from its bill', () => {
    // 200 + 5% GST 10 + delivery 25 + 2 km at 8 = 41 + fee 5 + 18% GST 0.90 = 256.90, rounded to 257.
    expect(small).toMatchObject({
      itemsPaise: 20_000,
      gstPaise: 1_000,
      deliveryPaise: 4_100,
      waivedDeliveryPaise: 0,
      platformFeePaise: 500,
      platformFeeGstPaise: 90,
      roundOffPaise: 10,
      totalPaise: 25_700,
      commissionPaise: 2_000,
    })
    // Free delivery from Rs 500: the Rs 25 fee is what the platform paid.
    expect(large).toMatchObject({ deliveryPaise: 0, waivedDeliveryPaise: 2_500, totalPaise: 63_600, commissionPaise: 9_300 })
  })

  it('adds the stores up, key by key', () => {
    expect(totals([small, large])).toEqual({
      orders: 2,
      units: 12,
      itemsPaise: 80_000,
      gstPaise: 4_000,
      deliveryPaise: 4_100,
      waivedDeliveryPaise: 2_500,
      platformFeePaise: 1_000,
      platformFeeGstPaise: 180,
      roundOffPaise: 20,
      discountPaise: 0,
      totalPaise: 89_300,
      commissionPaise: 11_300,
    })
  })

  it('keeps the lines adding up to the total', () => {
    const all = totals([small, large])
    expect(all.itemsPaise + all.gstPaise + all.deliveryPaise + all.platformFeePaise + all.platformFeeGstPaise + all.roundOffPaise).toBe(
      all.totalPaise
    )
  })

  it('is all zero without orders, and does not change what it was given', () => {
    const before = { ...small }
    expect(Object.values(totals([])).every((value) => value === 0)).toBe(true)
    totals([small, small])
    expect(small).toEqual(before)
  })
})

describe('tax split', () => {
  it('gives each income its own GST, and none on delivery', () => {
    const all = totals([sold(20_000, 4, 1000, 3), sold(60_000, 1, 1550, 9)])
    const tax = taxSplit(all)
    expect(tax).toEqual([
      { source: 'products', incomePaise: 80_000, taxPaise: 4_000 },
      { source: 'delivery', incomePaise: 4_100, taxPaise: 0 },
      { source: 'platform_fee', incomePaise: 1_000, taxPaise: 180 },
    ])
    // Income, tax and the round-off are the whole of what customers paid.
    const paid = tax.reduce((sum, row) => sum + row.incomePaise + row.taxPaise, 0)
    expect(paid + all.roundOffPaise).toBe(all.totalPaise)
  })
})

describe('store rating', () => {
  it('is the average with one decimal, and 0 when nobody rated', () => {
    expect(averageRating(13, 3)).toBe(4.3)
    expect(averageRating(0, 0)).toBe(0)
  })

  it('replaces the sum of stars in a store row', () => {
    const row = { ...sold(20_000, 4, 1000, 3), id: '0198c0de-0000-7000-8000-000000000001', name: 'Fresh Mart', ratingSum: 9, ratingCount: 2 }
    const store = toStoreSales(row)
    expect(store).toMatchObject({ name: 'Fresh Mart', rating: 4.5, ratingCount: 2, totalPaise: 25_700 })
    expect(store).not.toHaveProperty('ratingSum')
  })
})
