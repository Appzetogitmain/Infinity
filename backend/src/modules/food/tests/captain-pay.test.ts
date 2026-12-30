import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getCaptainPay } from '@/core/settings/captain-pay'
import { db } from '@/config/database'
import { priceCart } from '../quote.service'

vi.mock('@/core/settings/captain-pay', () => ({ getCaptainPay: vi.fn() }))
vi.mock('../settings.service', async () => {
  const { foodSettingsSchema } = await import('@contracts/food')
  // Food's own: ₹30 up to 3 km.
  const settings = foodSettingsSchema.parse({ delivery: { rider: { basePaise: 3_000, includedKm: 3, perKmPaise: 600 } } })
  return { getSettings: async () => settings }
})
vi.mock('@/config/database', () => ({
  db: { foodRestaurant: { findFirst: vi.fn() }, foodItem: { findMany: vi.fn() }, foodCoupon: { findUnique: vi.fn() }, foodZone: { findMany: async () => [] } },
}))

const here = { latitude: 22.72, longitude: 75.86 }
const item = {
  id: 'i1', name: 'Thali', foodType: 'veg', pricePaise: 60_000, isDeleted: false, approvalStatus: 'approved', isAvailable: true,
  category: { isActive: true, approvalStatus: 'approved' }, variants: [], addons: [], minQuantity: 1, maxQuantity: 0,
  priceIncludesGst: null, isFreeDelivery: false, packagingPaise: 0, packagingUnits: 1,
  mealTimes: [], availableDays: [],
}
const cart = { restaurantId: 'r1', isTakeaway: false, lines: [{ itemId: 'i1', variantId: null, quantity: 1, addons: [] }], location: here, couponCode: '', tipPaise: 1_000 }

beforeEach(() => {
  vi.mocked(db.foodRestaurant.findFirst).mockResolvedValue({ ...here, id: 'r1', priceIncludesGst: false, timings: [] } as never)
  vi.mocked(db.foodItem.findMany).mockResolvedValue([item] as never)
})

describe('what a captain gets for a Food order', () => {
  it('is the amount of Food until Global > Captain Commission is saved', async () => {
    vi.mocked(getCaptainPay).mockResolvedValue({ delivery: null })
    expect((await priceCart('c1', cart)).riderPayPaise).toBe(3_000 + 1_000)
  })

  it('is the one rule of Global once it is saved, with the tip on top', async () => {
    const incentive = { isEnabled: true, minOrderPaise: 50_000, bps: 500 }
    vi.mocked(getCaptainPay).mockResolvedValue({ delivery: { basePaise: 4_500, includedKm: 3, perKmPaise: 600, incentive } })
    // 45 base + 5% of 600 + 10 tip
    expect((await priceCart('c1', cart)).riderPayPaise).toBe(4_500 + 3_000 + 1_000)
  })
})
