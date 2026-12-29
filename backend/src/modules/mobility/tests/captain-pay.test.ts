import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/config/database'
import { getCaptainPay } from '@/core/settings/captain-pay'
import { splitFare } from '../fare'
import { priceTrip } from '../quote.service'

vi.mock('@/core/settings/captain-pay', () => ({ getCaptainPay: vi.fn() }))
vi.mock('../road', () => ({ roadThrough: async () => ({ meters: 5_000, minutes: 12, polyline: '' }) }))
vi.mock('@/config/database', () => ({
  db: {
    taxiZone: { findMany: vi.fn() }, taxiVehicleType: { findMany: vi.fn() },
    taxiFare: { findMany: vi.fn() }, taxiSurgeSlot: { findMany: vi.fn() },
  },
}))

const at = (latitude: number, longitude: number) => ({ latitude, longitude, address: 'Indore' })
const zone = {
  id: 'z1', cityId: 'c1', isAirport: false, isSurgeOn: false,
  polygon: [at(22, 75), at(22, 76), at(23, 76), at(23, 75)],
}
/** The fare keeps 20% itself. */
const fare = { vehicleTypeId: 'v1', zoneId: null, rule: { basePaise: 20_000, commission: { type: 'percent', bps: 2_000 } } }
const trip = { service: 'ride' as const, pickup: at(22.72, 75.86), drop: at(22.73, 75.87), stops: [], scheduledFor: null, outstation: null }

beforeEach(() => {
  vi.mocked(db.taxiZone.findMany).mockResolvedValue([zone] as never)
  vi.mocked(db.taxiVehicleType.findMany).mockResolvedValue([{ id: 'v1' }] as never)
  vi.mocked(db.taxiFare.findMany).mockResolvedValue([fare] as never)
  vi.mocked(db.taxiSurgeSlot.findMany).mockResolvedValue([])
})

/** What the platform keeps of the ride that would be booked now. */
async function kept() {
  const [priced] = (await priceTrip(trip)).vehicles
  const bill = { earnedPaise: priced!.fare.totalPaise, surgePaise: 0, tipPaise: 0, platformOnlyPaise: 0, discountPaise: 0 }
  return splitFare(priced!.rule, bill).commissionPaise
}

describe('what the platform keeps of a ride', () => {
  it('is the commission of the fare until Global > Captain Commission is saved', async () => {
    vi.mocked(getCaptainPay).mockResolvedValue({ delivery: null, ride: null })
    expect(await kept()).toBe(4_000)
  })

  it('is the one commission of Global once it is saved', async () => {
    vi.mocked(getCaptainPay).mockResolvedValue({ delivery: null, ride: { type: 'percent', bps: 1_000 } })
    expect(await kept()).toBe(2_000)
    vi.mocked(getCaptainPay).mockResolvedValue({ delivery: null, ride: { type: 'flat', paise: 2_500 } })
    expect(await kept()).toBe(2_500)
  })
})
