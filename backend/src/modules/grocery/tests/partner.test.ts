import { describe, expect, it } from 'vitest'
import { groceryStates } from '@contracts/grocery'
import { packStockSchema, registerStoreSchema, storeChoices, storeOrdersSchema, storeProductInputSchema, storeStatusSchema } from '@contracts/grocery/partner'
import { nextStates } from '../grocery.flow'

describe('what the store may do with an order', () => {
  it('accepts or refuses a new order', () => {
    expect(nextStates('store', 'created')).toEqual(['confirmed', 'cancelled_by_restaurant'])
  })

  it('packs an accepted order, or marks it packed at once', () => {
    expect(nextStates('store', 'confirmed')).toEqual(['preparing', 'ready_for_pickup', 'cancelled_by_restaurant'])
    expect(nextStates('store', 'preparing')).toEqual(['ready_for_pickup', 'cancelled_by_restaurant'])
  })

  it('takes a packed order out itself, because there is no driver', () => {
    expect(nextStates('store', 'ready_for_pickup')).toEqual(['picked_up', 'cancelled_by_restaurant'])
    expect(nextStates('store', 'reached_pickup')).toEqual(['picked_up', 'cancelled_by_restaurant'])
  })

  it('can only deliver an order that is on the way', () => {
    expect(nextStates('store', 'picked_up')).toEqual(['delivered'])
    expect(nextStates('store', 'reached_drop')).toEqual(['delivered'])
  })

  it('cannot change a finished order', () => {
    for (const state of ['delivered', 'cancelled_by_customer', 'cancelled_by_restaurant', 'cancelled_by_admin'] as const) {
      expect(nextStates('store', state)).toEqual([])
    }
  })

  it('never chooses a status of the customer, the admin or a driver', () => {
    const chosen = new Set(groceryStates.flatMap((state) => nextStates('store', state)))
    expect([...chosen].sort()).toEqual([...storeChoices].sort())
  })

  it('leaves the others as they were', () => {
    expect(nextStates('customer', 'created')).toEqual(['cancelled_by_customer'])
    expect(nextStates('admin', 'created')).toEqual(['confirmed', 'cancelled_by_restaurant', 'cancelled_by_admin'])
    expect(nextStates('system', 'created')).toEqual(['cancelled_by_admin'])
  })
})

describe('what the store sends', () => {
  it('needs a reason to refuse an order', () => {
    expect(storeStatusSchema.safeParse({ to: 'cancelled_by_restaurant' }).success).toBe(false)
    expect(storeStatusSchema.safeParse({ to: 'cancelled_by_restaurant', reason: ' no ' }).success).toBe(false)
    expect(storeStatusSchema.safeParse({ to: 'cancelled_by_restaurant', reason: 'Item out of stock' }).success).toBe(true)
  })

  it('refuses a status that is not the store’s to choose', () => {
    expect(storeStatusSchema.safeParse({ to: 'cancelled_by_admin', reason: 'Because' }).success).toBe(false)
    expect(storeStatusSchema.safeParse({ to: 'reached_drop' }).success).toBe(false)
    expect(storeStatusSchema.safeParse({ to: 'delivered', otp: '12' }).success).toBe(false)
    expect(storeStatusSchema.parse({ to: 'delivered', otp: '0412' })).toEqual({ to: 'delivered', otp: '0412' })
  })

  it('lists live or past orders', () => {
    expect(storeOrdersSchema.parse({ group: 'past', limit: '50' })).toEqual({ group: 'past', limit: 50 })
    expect(storeOrdersSchema.safeParse({ group: 'all' }).success).toBe(false)
  })

  const store = {
    name: 'Fresh Corner',
    ownerName: 'Asha',
    phone: '9876543210',
    addressLine: '12 Market Road',
    city: 'Indore',
    state: 'Madhya Pradesh',
    pincode: '452001',
    location: { latitude: 22.7, longitude: 75.8 },
  }

  it('registers a store without the fields only an admin sets', () => {
    const parsed = registerStoreSchema.parse({ ...store, isActive: true, isAcceptingOrders: true, commissionBps: 0 })
    expect(parsed).toMatchObject({ storeType: 'grocery', deliveryMinutes: 30, minOrderPaise: 0, openTime: '', closeTime: '' })
    expect(parsed).not.toHaveProperty('isActive')
    expect(parsed).not.toHaveProperty('isAcceptingOrders')
    expect(parsed).not.toHaveProperty('commissionBps')
  })

  it('wants both times or none', () => {
    expect(registerStoreSchema.safeParse({ ...store, openTime: '09:00' }).success).toBe(false)
    expect(registerStoreSchema.safeParse({ ...store, openTime: '09:00', closeTime: '22:00' }).success).toBe(true)
  })

  const product = { categoryId: '0193e2a0-0000-7000-8000-000000000001', name: 'Toor dal' }

  it('checks every pack of a product', () => {
    const pack = { label: '1 kg', pricePaise: 16_000 }
    expect(storeProductInputSchema.parse({ ...product, packs: [pack] }).packs[0]).toEqual({ ...pack, mrpPaise: 0, stock: null })
    expect(storeProductInputSchema.safeParse({ ...product, packs: [] }).success).toBe(false)
    expect(storeProductInputSchema.safeParse({ ...product, packs: [{ ...pack, mrpPaise: 15_000 }] }).success).toBe(false)
    expect(storeProductInputSchema.safeParse({ ...product, packs: [pack, { ...pack, label: '1 KG' }] }).success).toBe(false)
    expect(storeProductInputSchema.parse({ ...product, storeId: 'someone-else', packs: [pack] })).not.toHaveProperty('storeId')
  })

  it('sets stock to a whole number, or to not counted', () => {
    expect(packStockSchema.parse({ stock: null })).toEqual({ stock: null })
    expect(packStockSchema.parse({ stock: 12 })).toEqual({ stock: 12 })
    expect(packStockSchema.safeParse({ stock: -1 }).success).toBe(false)
    expect(packStockSchema.safeParse({}).success).toBe(false)
  })
})
