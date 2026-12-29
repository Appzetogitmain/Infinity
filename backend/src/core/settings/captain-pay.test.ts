import { describe, expect, it, vi } from 'vitest'
import { captainPayChangeSchema, captainPaySchema, deliveryPayOf } from '@contracts/captain-pay'
import { getAppSetting } from './app-settings'
import { getCaptainPay } from './captain-pay'

vi.mock('./app-settings', () => ({ getAppSetting: vi.fn(), saveAppSettings: vi.fn() }))

/** ₹30 for the first 3 km, ₹6 a km after that, and 5% of the goods from ₹500. */
const pay = { basePaise: 3_000, includedKm: 3, perKmPaise: 600, bonusBps: 500, bonusFromPaise: 50_000 }

describe('what captains get', () => {
  it('pays one delivery by its distance, with the extra on a big order', () => {
    expect(deliveryPayOf(pay, 2, 10_000)).toBe(3_000)
    expect(deliveryPayOf(pay, 5.5, 10_000)).toBe(4_500)
    expect(deliveryPayOf(pay, 2, 50_000)).toBe(5_500)
    expect(deliveryPayOf({ ...pay, bonusBps: 0, bonusFromPaise: 0 }, 2, 90_000)).toBe(3_000)
  })

  it('is empty until an admin saves it, so each module keeps its own', async () => {
    vi.mocked(getAppSetting).mockResolvedValue(undefined)
    expect(await getCaptainPay()).toEqual({ delivery: null, ride: null })
  })

  it('reads what was saved', async () => {
    const ride = { type: 'percent', bps: 1_500 } as const
    vi.mocked(getAppSetting).mockResolvedValue(JSON.stringify({ delivery: pay, ride }))
    expect(await getCaptainPay()).toEqual({ delivery: pay, ride })
  })

  it('refuses amounts that cannot be right', () => {
    expect(captainPayChangeSchema.safeParse({ ride: { type: 'percent', bps: 10_001 } }).success).toBe(false)
    expect(captainPayChangeSchema.safeParse({ delivery: { ...pay, basePaise: -1 } }).success).toBe(false)
    expect(captainPayChangeSchema.safeParse({ delivery: { basePaise: 3_000 } }).success).toBe(false)
    expect(captainPayChangeSchema.safeParse({ delivery: null }).success).toBe(false)
    expect(captainPaySchema.parse({})).toEqual({ delivery: null, ride: null })
  })
})
