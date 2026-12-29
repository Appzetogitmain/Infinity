import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fareInputSchema } from '@contracts/mobility'
import { db } from '@/config/database'
import { priceTrip } from '../quote.service'

vi.mock('../road', () => ({ roadThrough: async () => ({ meters: 150_000, minutes: 180, polyline: '' }) }))
vi.mock('@/config/database', () => ({
  db: {
    taxiZone: { findMany: vi.fn() }, taxiVehicleType: { findMany: vi.fn() },
    taxiFare: { findMany: vi.fn() }, taxiSurgeSlot: { findMany: vi.fn() },
  },
}))

const at = (latitude: number, longitude: number) => ({ latitude, longitude, address: 'A place' })
const city = { id: 'z1', cityId: 'c1', isAirport: false, isSurgeOn: false, polygon: [at(22, 75), at(22, 76), at(23, 76), at(23, 75)] }
const trip = {
  service: 'outstation' as const, pickup: at(22.72, 75.86), drop: at(23.26, 77.41), stops: [], scheduledFor: null,
  outstation: { tripType: 'one_way' as const, returnAt: null, passengers: 1 },
}
const rates = { basePaise: 50_000, includedKm: 0, perKmPaise: 1_200 }
const rideCommission = { type: 'percent', bps: 2_000 }

const fareWith = (outstation: object) => {
  const fare = { vehicleTypeId: 'v1', zoneId: null, rule: { basePaise: 20_000, commission: rideCommission, outstation } }
  vi.mocked(db.taxiFare.findMany).mockResolvedValue([fare] as never)
}
const commissionBooked = async () => (await priceTrip(trip)).vehicles[0]!.rule.commission

beforeEach(() => {
  vi.mocked(db.taxiZone.findMany).mockResolvedValue([city] as never)
  vi.mocked(db.taxiVehicleType.findMany).mockResolvedValue([{ id: 'v1' }] as never)
  vi.mocked(db.taxiSurgeSlot.findMany).mockResolvedValue([])
})

describe('the commission of an outstation trip', () => {
  it('is the one of the city ride while outstation has none of its own', async () => {
    fareWith(rates)
    expect(await commissionBooked()).toEqual(rideCommission)
  })

  it('is its own once one is set', async () => {
    fareWith({ ...rates, commission: { type: 'flat', paise: 30_000 } })
    expect(await commissionBooked()).toEqual({ type: 'flat', paise: 30_000 })
  })

  it('is kept when the fare is saved', () => {
    const commission = { type: 'percent', bps: 800 }
    const saved = fareInputSchema.parse({
      vehicleTypeId: '00000000-0000-7000-8000-000000000001', cityId: '00000000-0000-7000-8000-000000000002',
      service: 'ride', rule: { basePaise: 20_000, outstation: { ...rates, commission } },
    })
    expect(saved.rule.outstation?.commission).toEqual(commission)
  })
})
