import { describe, expect, it, vi } from 'vitest'
import { alongRoad, decodeRoad, legOf, minutesLeft, riderRoads } from '../track'

vi.mock('@/core/location/route', () => ({ cityMinutes: () => 7, measureRoute: vi.fn() }))

/** Google's own example: three places in California. */
const LINE = '_p~iF~ps|U_ulLnnqC_mqNvxq`@'
const [start, middle, end] = decodeRoad(LINE)
const near = (point: typeof start, metres: number) => ({ latitude: point!.latitude, longitude: point!.longitude + metres / 111_320 / Math.cos((point!.latitude * Math.PI) / 180) })

describe('the road of the rider', () => {
  it('reads the encoding of Google, also when it is cut off', () => {
    expect([start, middle, end]).toEqual([
      { latitude: 38.5, longitude: -120.2 },
      { latitude: 40.7, longitude: -120.95 },
      { latitude: 43.252, longitude: -126.453 },
    ])
    expect(decodeRoad(LINE.slice(0, -2))).toHaveLength(2)
    expect(decodeRoad('')).toEqual([])
  })

  it('says how much of the road is left', () => {
    const road = [{ latitude: 22.7, longitude: 75.8 }, { latitude: 22.8, longitude: 75.8 }]
    expect(alongRoad(road, road[0]!).left).toBeCloseTo(1)
    expect(alongRoad(road, { latitude: 22.75, longitude: 75.8 }).left).toBeCloseTo(0.5)
    expect(alongRoad(road, road[1]!).left).toBeCloseTo(0)
    expect(alongRoad(road, near(road[0], 200)).away).toBeCloseTo(200, -1)
    expect(alongRoad([], road[0]!).away).toBe(Infinity)
  })

  it('asks once while the rider follows the road, however often the app looks', async () => {
    const measure = vi.fn(async () => ({ meters: 1, minutes: 20, polyline: LINE }))
    const roadOf = riderRoads(measure)
    const [first, second] = await Promise.all([roadOf('o', start!, end!, 0), roadOf('o', start!, end!, 0)])
    expect(first).toEqual({ minutes: 20, polyline: LINE })
    expect(second).toEqual(first)
    expect((await roadOf('o', middle!, end!, 3_600_000)).minutes).toBeLessThan(20)
    await roadOf('o', near(middle, 100), end!, 7_200_000)
    expect(measure).toHaveBeenCalledOnce()
  })

  it('asks again when the rider took another road, but not more than once a minute and six times', async () => {
    const measure = vi.fn(async () => ({ meters: 1, minutes: 20, polyline: LINE }))
    const roadOf = riderRoads(measure)
    await roadOf('o', start!, end!, 0)
    const lost = near(start, 900)
    // Until the new road is there, the old one is not shown.
    expect(await roadOf('o', lost, end!, 30_000)).toEqual({ minutes: 7, polyline: '' })
    expect(measure).toHaveBeenCalledTimes(1)
    for (let minute = 2; minute < 30; minute += 2) await roadOf('o', lost, end!, minute * 60_000)
    expect(measure).toHaveBeenCalledTimes(6)
  })

  it('estimates the time without a road, and waits ten minutes before it asks again', async () => {
    const measure = vi.fn(async () => ({ meters: 1, minutes: 20, polyline: '' }))
    const roadOf = riderRoads(measure)
    expect(await roadOf('o', start!, end!, 0)).toEqual({ minutes: 7, polyline: '' })
    await roadOf('o', start!, end!, 9 * 60_000)
    expect(measure).toHaveBeenCalledTimes(1)
    await roadOf('o', start!, end!, 11 * 60_000)
    expect(measure).toHaveBeenCalledTimes(2)
  })
})

describe('what the customer is told', () => {
  it('names the leg only while the rider is riding', () => {
    expect(legOf('preparing', false)).toBeNull()
    expect(legOf('preparing', true)).toBe('to_restaurant')
    expect(legOf('reached_pickup', true)).toBeNull()
    expect(legOf('picked_up', true)).toBe('to_customer')
    expect(legOf('reached_drop', true)).toBeNull()
  })

  it('counts the cooking and the ride', () => {
    const now = new Date('2026-12-29T12:00:00Z')
    const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000)
    const base = { acceptedAt: ago(10), pickedUpAt: null, prepMinutes: 30, distanceKm: 5, hasRider: true, isTakeaway: false, legMinutes: null }
    expect(minutesLeft({ ...base, status: 'created', acceptedAt: null, hasRider: false }, now)).toBe(42)
    expect(minutesLeft({ ...base, status: 'preparing' }, now)).toBe(32)
    // The rider needs longer than the kitchen.
    expect(minutesLeft({ ...base, status: 'preparing', legMinutes: 25 }, now)).toBe(37)
    expect(minutesLeft({ ...base, status: 'ready_for_pickup', legMinutes: 4 }, now)).toBe(16)
    expect(minutesLeft({ ...base, status: 'ready_for_pickup', hasRider: false }, now)).toBeNull()
    expect(minutesLeft({ ...base, status: 'picked_up', legMinutes: 6 }, now)).toBe(6)
    expect(minutesLeft({ ...base, status: 'picked_up', pickedUpAt: ago(5) }, now)).toBe(7)
    expect(minutesLeft({ ...base, status: 'picked_up', pickedUpAt: ago(60) }, now)).toBeNull()
    expect(minutesLeft({ ...base, status: 'reached_drop' }, now)).toBeNull()
  })
  it('counts only the cooking of a takeaway', () => {
    const now = new Date('2026-12-29T12:00:00Z')
    const base = { acceptedAt: new Date('2026-12-29T11:50:00Z'), pickedUpAt: null, prepMinutes: 30, distanceKm: 5, hasRider: false, isTakeaway: true, legMinutes: null }
    expect(minutesLeft({ ...base, status: 'created', acceptedAt: null }, now)).toBe(30)
    expect(minutesLeft({ ...base, status: 'preparing' }, now)).toBe(20)
    expect(minutesLeft({ ...base, status: 'ready_for_pickup' }, now)).toBeNull()
  })
})
