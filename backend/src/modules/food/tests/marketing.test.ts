import { describe, expect, it } from 'vitest'
import { cashbackInputSchema, referralSettingsSchema } from '@contracts/food/marketing'
import { notificationInputSchema } from '@contracts/food/notifications'
import { channelsView, enabledStates, orderMessages, orderWords } from '../notifications.rules'

const order = { number: 'F7K2M9QX', reason: '' }

describe('a cashback offer', () => {
  const tenPercent = { title: 'Weekend', cashbackType: 'percent', percentBps: 1000 }
  const isGood = (offer: object) => cashbackInputSchema.safeParse(offer).success

  it('needs an amount above zero for the chosen type', () => {
    expect(isGood(tenPercent)).toBe(true)
    expect(isGood({ ...tenPercent, percentBps: 0 })).toBe(false)
    expect(isGood({ ...tenPercent, cashbackType: 'flat' })).toBe(false)
    expect(isGood({ ...tenPercent, cashbackType: 'flat', flatPaise: 5000 })).toBe(true)
  })
  it('is at most the whole order, in whole paise', () => {
    expect(isGood({ ...tenPercent, percentBps: 10_001 })).toBe(false)
    expect(isGood({ ...tenPercent, minOrderPaise: 10.5 })).toBe(false)
  })
  it('ends after it starts, also when the two times are written differently', () => {
    expect(isGood({ ...tenPercent, startsAt: '2026-12-27T00:00:00Z', endsAt: '2026-12-26T00:00:00Z' })).toBe(false)
    expect(isGood({ ...tenPercent, startsAt: '2026-12-26T00:00:00.500Z', endsAt: '2026-12-26T00:00:00Z' })).toBe(false)
  })
})

describe('referral rewards', () => {
  it('pay nobody until an admin sets them', () => {
    expect(Object.values(referralSettingsSchema.parse({})).every((value) => value === 0)).toBe(true)
  })
  it('are never below zero', () => {
    expect(referralSettingsSchema.safeParse({ customerRewardPaise: -1 }).success).toBe(false)
    expect(referralSettingsSchema.safeParse({ customerLimit: 1.5 }).success).toBe(false)
  })
})

describe('a message to chosen people', () => {
  it('needs at least one person', () => {
    const message = { title: 'Hello', message: 'We are open.', audience: 'selected' }
    expect(notificationInputSchema.safeParse(message).success).toBe(false)
    expect(notificationInputSchema.safeParse({ ...message, audience: 'customers' }).success).toBe(true)
  })
})

describe('the words for a step of an order', () => {
  it('are the built-in ones until an admin writes some', () => {
    expect(orderWords({}, 'delivered', order)).toEqual({ title: 'Order delivered (#F7K2M9QX)', message: 'Enjoy your meal!' })
    const saved = { delivered: { isEnabled: true, title: 'Done: {orderId}', message: '' } }
    expect(orderWords(saved, 'delivered', order)).toEqual({ title: 'Done: F7K2M9QX', message: 'Enjoy your meal!' })
  })
  it('take the reason as it was written, and close the gap without one', () => {
    const saved = { cancelled_by_admin: { isEnabled: true, title: '', message: 'Sorry. {reason} Call us.' } }
    expect(orderWords(saved, 'cancelled_by_admin', order).message).toBe('Sorry. Call us.')
    expect(orderWords(saved, 'cancelled_by_admin', { ...order, reason: 'Cost $& more.' }).message).toBe('Sorry. Cost $& more. Call us.')
  })
  it('are not given for a step that is switched off', () => {
    const saved = { preparing: { isEnabled: false, title: '', message: '' } }
    expect(enabledStates(saved)).not.toContain('preparing')
    expect(orderMessages(saved).filter((one) => !one.isEnabled).map((one) => one.state)).toEqual(['preparing'])
  })
})

describe('the notification switches', () => {
  it('are on until switched off, and a locked one stays on', () => {
    const view = channelsView({ customer_support: false, restaurant_new_order: false })
    expect(view.filter((one) => !one.isOn).map((one) => one.key)).toEqual(['customer_support'])
  })
})
