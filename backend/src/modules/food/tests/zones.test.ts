import { describe, expect, it } from 'vitest'
import {
  checkServed,
  isInsidePolygon,
  polygonAreaKm2,
  polygonCentre,
  polygonProblem,
  zoneCheckQuerySchema,
  zoneInputSchema,
  type ZonePoint,
} from '@contracts/food/zones'

const at = (latitude: number, longitude: number): ZonePoint => ({ latitude, longitude })
/** About 11 km by 11 km around the middle of Indore. */
const square = [at(22.7, 75.8), at(22.7, 75.9), at(22.8, 75.9), at(22.8, 75.8)]
/** An L: the square without its north-east quarter. */
const corner = [at(22.7, 75.8), at(22.7, 75.9), at(22.75, 75.9), at(22.75, 75.85), at(22.8, 75.85), at(22.8, 75.8)]

describe('zone shapes', () => {
  it('knows what is inside, whichever way the corners run', () => {
    for (const shape of [square, [...square].reverse()]) {
      expect(isInsidePolygon(at(22.75, 75.85), shape)).toBe(true)
      expect(isInsidePolygon(at(22.75, 75.95), shape)).toBe(false)
      expect(isInsidePolygon(at(22.85, 75.85), shape)).toBe(false)
      expect(isInsidePolygon(at(22.65, 75.75), shape)).toBe(false)
    }
  })

  it('leaves out the notch of a shape that bends inwards', () => {
    expect(isInsidePolygon(at(22.72, 75.88), corner)).toBe(true)
    expect(isInsidePolygon(at(22.78, 75.82), corner)).toBe(true)
    expect(isInsidePolygon(at(22.78, 75.88), corner)).toBe(false)
  })

  it('has nothing inside fewer than three corners', () => {
    expect(isInsidePolygon(at(22.7, 75.8), [])).toBe(false)
    expect(isInsidePolygon(at(22.7, 75.85), [at(22.7, 75.8), at(22.7, 75.9)])).toBe(false)
  })

  it('measures the area in square kilometres', () => {
    // 0.1 degree is 11.132 km north and, at the middle of the square, 11.132 x cos(22.75 degrees) km east.
    expect(polygonAreaKm2(square)).toBeCloseTo(11.132 * 11.132 * Math.cos((22.75 * Math.PI) / 180), 1)
    expect(polygonAreaKm2([...square].reverse())).toBeCloseTo(polygonAreaKm2(square), 6)
    expect(polygonAreaKm2([...square.slice(2), ...square.slice(0, 2)])).toBeCloseTo(polygonAreaKm2(square), 6)
    // Each shape is laid flat at the middle latitude of its own corners, so this is right to a tenth of a percent.
    expect(polygonAreaKm2(corner) / polygonAreaKm2(square)).toBeCloseTo(0.75, 2)
    expect(polygonAreaKm2([at(22.7, 75.8), at(22.8, 75.9)])).toBe(0)
  })

  it('finds the middle', () => {
    const centre = polygonCentre(square)!
    expect(centre.latitude).toBeCloseTo(22.75, 5)
    expect(centre.longitude).toBeCloseTo(75.85, 5)
    // The middle of the L is pulled away from the missing quarter.
    const bent = polygonCentre(corner)!
    expect(bent.latitude).toBeLessThan(22.75)
    expect(bent.longitude).toBeLessThan(75.85)
    expect(isInsidePolygon(bent, corner)).toBe(true)
    expect(polygonCentre([at(22.7, 75.8), at(22.8, 75.9)])).toEqual(at(22.75, 75.85))
    expect(polygonCentre([])).toBeNull()
  })
})

describe('zone rules', () => {
  it('accepts a real shape', () => {
    expect(polygonProblem(square)).toBe('')
    expect(polygonProblem(corner)).toBe('')
  })

  it('refuses shapes that cannot be an area', () => {
    expect(polygonProblem(square.slice(0, 2))).toContain('at least 3')
    expect(polygonProblem(Array.from({ length: 201 }, (_, i) => at(22 + i / 1000, 75 + (i % 7) / 100)))).toContain('at most 200')
    expect(polygonProblem([at(22.7, 75.8), at(22.7, 75.8), at(22.7, 75.8)])).toContain('different places')
    expect(polygonProblem([at(22.7, 75.8), at(22.8, 75.9), at(22.7, 75.8), at(22.8, 75.9)])).toContain('different places')
    expect(polygonProblem([at(22.7, 75.8), at(22.75, 75.85), at(22.8, 75.9)])).toContain('one line')
    expect(polygonProblem([at(22.7, 75.8), at(122.7, 75.9), at(22.8, 75.9)])).toContain('Point 2')
    expect(polygonProblem([at(22.7, 75.8), at(22.7, 75.9), at(Number.NaN, 75.9)])).toContain('Point 3')
  })

  it('checks a zone an admin saves', () => {
    const zone = { name: '  Indore Central ', city: 'Indore', polygon: square }
    expect(zoneInputSchema.parse(zone)).toMatchObject({ name: 'Indore Central', isActive: true, notes: '' })
    expect(zoneInputSchema.safeParse({ ...zone, name: ' ' }).success).toBe(false)
    expect(zoneInputSchema.safeParse({ ...zone, city: '' }).success).toBe(false)
    expect(zoneInputSchema.safeParse({ ...zone, polygon: square.slice(0, 2) }).success).toBe(false)
    expect(zoneInputSchema.safeParse({ ...zone, polygon: [...square, at(91, 75.8)] }).success).toBe(false)
    expect(zoneInputSchema.safeParse({ ...zone, polygon: [at(22.7, 75.8), at(22.75, 75.85), at(22.8, 75.9)] }).success).toBe(false)
  })
})

describe('is this place served', () => {
  const central = { id: '0193f2a0-0000-7000-8000-000000000001', name: 'Central', polygon: square }
  const west = {
    id: '0193f2a0-0000-7000-8000-000000000002',
    name: 'West',
    polygon: [at(22.7, 75.7), at(22.7, 75.8), at(22.8, 75.8), at(22.8, 75.7)],
  }

  it('serves everywhere until a zone is active', () => {
    expect(checkServed([], at(28.6, 77.2))).toEqual({ isServed: true, zone: null })
  })

  it('serves only inside a zone once one is active', () => {
    expect(checkServed([central, west], at(22.75, 75.85))).toEqual({
      isServed: true,
      zone: { id: central.id, name: 'Central' },
    })
    expect(checkServed([central, west], at(22.75, 75.75)).zone?.name).toBe('West')
    expect(checkServed([central, west], at(28.6, 77.2))).toEqual({ isServed: false, zone: null })
  })

  it('reads the place from the address of the request', () => {
    expect(zoneCheckQuerySchema.parse({ latitude: '22.75', longitude: ' 75.85 ' })).toEqual(at(22.75, 75.85))
    // Number('') is 0, which is a real place in the sea: an empty value must not pass as it.
    expect(zoneCheckQuerySchema.safeParse({ latitude: '', longitude: '75.85' }).success).toBe(false)
    expect(zoneCheckQuerySchema.safeParse({ longitude: '75.85' }).success).toBe(false)
    expect(zoneCheckQuerySchema.safeParse({ latitude: 'north', longitude: '75.85' }).success).toBe(false)
    expect(zoneCheckQuerySchema.safeParse({ latitude: '90.5', longitude: '75.85' }).success).toBe(false)
  })
})
