import { describe, expect, it } from 'vitest'
import { couponSwitchSchema, restaurantCouponSchema } from '@contracts/food/partner-offers'

const mine = '019b0000-0000-7000-8000-000000000001'
const other = '019b0000-0000-7000-8000-000000000002'
const tenPercent = { code: 'spice10', discountType: 'percent', percentBps: 1000 }
const check = (body: unknown) => restaurantCouponSchema(mine).safeParse(body)
const firstIssue = (body: unknown) => {
  const { path, message } = check(body).error!.issues[0]!
  return { path, message }
}

describe("a restaurant's own coupon", () => {
  it('is tied to the restaurant of the route, with the same defaults as an admin coupon', () => {
    expect(check(tenPercent).data).toMatchObject({
      code: 'SPICE10',
      restaurantId: mine,
      isActive: true,
      usageLimit: null,
      endsAt: null,
    })
  })

  it('can never be for every restaurant or for another one', () => {
    expect(check({ ...tenPercent, restaurantId: null }).data?.restaurantId).toBe(mine)
    expect(check({ ...tenPercent, restaurantId: other }).data?.restaurantId).toBe(mine)
  })

  it('keeps the rules of an admin coupon', () => {
    expect(firstIssue({ ...tenPercent, percentBps: 0 })).toEqual({
      path: ['discountType'],
      message: 'Enter a discount above zero.',
    })
    expect(firstIssue({ ...tenPercent, code: 'no' }).path).toEqual(['code'])
    expect(
      firstIssue({ ...tenPercent, startsAt: '2026-12-25T00:00:00.000Z', endsAt: '2026-12-24T00:00:00.000Z' }).path
    ).toEqual(['endsAt'])
  })

  it('is switched on or off with nothing else in the body', () => {
    expect(couponSwitchSchema.safeParse({ isActive: false }).success).toBe(true)
    expect(couponSwitchSchema.safeParse({ isActive: false, restaurantId: null }).success).toBe(false)
  })
})
