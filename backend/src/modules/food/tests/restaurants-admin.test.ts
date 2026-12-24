import { describe, expect, it } from 'vitest'
import { adminCreateRestaurantSchema, adminRestaurantInputSchema } from '@contracts/food/restaurants'
import { circlePolygon, isInsidePolygon, polygonAreaKm2, polygonProblem } from '@contracts/food/zones'

const input = {
  name: 'Test Kitchen', ownerName: 'Test Owner', phone: '9000000001', addressLine: '1 Test Street', city: 'Indore', state: 'Madhya Pradesh',
  pincode: '452001', location: { latitude: 22.7196, longitude: 75.8577 }, fssaiNumber: '12345678901234',
}

describe('a restaurant that an admin adds', () => {
  it('keeps the owner number apart from the contact number, both as ten digits', () => {
    const parsed = adminCreateRestaurantSchema.parse({ ...input, ownerPhone: '+91 90000 00002' })
    expect(parsed).toMatchObject({ phone: '9000000001', ownerPhone: '9000000002', logo: '' })
  })

  it('needs an owner number only when it is added', () => {
    expect(adminCreateRestaurantSchema.safeParse(input).success).toBe(false)
    expect(adminRestaurantInputSchema.safeParse(input).success).toBe(true)
  })

  it('cannot carry an approval or a commission', () => {
    const parsed = adminRestaurantInputSchema.parse({ ...input, status: 'approved', commissionBps: 0, isActive: true })
    expect(parsed).not.toHaveProperty('status')
    expect(parsed).not.toHaveProperty('commissionBps')
    expect(parsed).not.toHaveProperty('isActive')
  })
})

describe('a round zone', () => {
  const centre = { latitude: 22.7196, longitude: 75.8577 }

  it('is a shape that can be saved, with about the area of the circle', () => {
    const circle = circlePolygon(centre, 3)
    expect(polygonProblem(circle)).toBe('')
    expect(polygonAreaKm2(circle) / (Math.PI * 9)).toBeCloseTo(1, 1)
  })

  it('reaches as far as its radius', () => {
    const circle = circlePolygon(centre, 3)
    const north = (km: number) => ({ ...centre, latitude: centre.latitude + km / 111.32 })
    expect(isInsidePolygon(north(2.9), circle)).toBe(true)
    expect(isInsidePolygon(north(3.1), circle)).toBe(false)
  })
})
