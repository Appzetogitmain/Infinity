import { describe, expect, it, vi } from 'vitest'
import type { ProductDto } from '@contracts/grocery'
import { adminProductInputSchema } from '@contracts/grocery/products'
import { defaultDocuments, documentKey, signUpDocumentsSchema } from '@contracts/grocery/sellers'
import { stockChangeSchema, stockState } from '@contracts/grocery/stock'
import { priceScopeSchema } from '@contracts/grocery/price-runs'
import { adjusted, netOf, revertible, scaled, standingOf, type RunLine } from '../price-runs'
import { changesOf, describeEdit, namedPacks, withEdit } from '../product-approval'
import { nextStock } from '../stock.service'

// The rules read no database. One of the files they are in does, so the client is left out and nothing connects.
vi.mock('@/config/database', () => ({ db: {} }))

const id = (n: number) => `0198c0de-0000-7000-8000-${String(n).padStart(12, '0')}`
const live: ProductDto = {
  id: id(1),
  storeId: id(2),
  categoryId: id(3),
  name: 'Milk',
  brand: '',
  description: '',
  image: '',
  isAvailable: true,
  packs: [{ id: id(10), label: '500 ml', pricePaise: 3000, mrpPaise: 3200, stock: 8 }],
}
const { name, brand, description, image, categoryId, isAvailable, packs } = live
const same = { name, brand, description, image, categoryId, isAvailable, packs }

describe('a price adjustment', () => {
  it('rounds to the nearest paisa', () => {
    expect(scaled(3333, 1000)).toBe(3666)
    expect(scaled(3335, 1000)).toBe(3669)
    expect(scaled(10_000, -1500)).toBe(8500)
  })

  it('moves the price and the MRP of every pack, and leaves no MRP at none', () => {
    const product = { priceAdjustBps: 0, packs: [{ id: 'a', pricePaise: 8000, mrpPaise: 10_000 }, { id: 'b', pricePaise: 500, mrpPaise: 0 }] }
    expect(adjusted(product, 1000)).toEqual({
      net: 1000,
      packs: [{ id: 'a', pricePaise: 8800, mrpPaise: 11_000 }, { id: 'b', pricePaise: 550, mrpPaise: 0 }],
    })
  })

  it('adds up runs that follow each other', () => {
    expect(netOf(1000, -1000)).toBe(-100)
    expect(netOf(0, 10_000)).toBe(10_000)
  })

  it('leaves a product alone past -90% or +300% in total, or when a price would be nothing or too high', () => {
    const one = (priceAdjustBps: number, pricePaise: number) => ({ priceAdjustBps, packs: [{ id: 'a', pricePaise, mrpPaise: 0 }] })
    expect(adjusted(one(-8500, 5000), -5000)).toBeNull()
    expect(adjusted(one(20_000, 5000), 10_000)).toBeNull()
    expect(adjusted(one(10_000, 5000), 10_000)).not.toBeNull()
    expect(adjusted(one(0, 1), -5100)).toBeNull()
    expect(adjusted(one(0, 9_000_000), 2000)).toBeNull()
    expect(adjusted({ priceAdjustBps: 0, packs: [] }, 1000)).toBeNull()
  })

  it('takes a percent between -50 and 100, other than 0', () => {
    for (const percentBps of [0, -5001, 10_001, 10.5]) expect(priceScopeSchema.safeParse({ percentBps }).success).toBe(false)
    for (const percentBps of [-5000, 1050, 10_000]) expect(priceScopeSchema.safeParse({ percentBps }).success).toBe(true)
  })

  it('puts back only products whose prices were not changed since', () => {
    const line = (productId: string, packId: string): RunLine => ({
      ...{ productId, packId, pricePaise: 100, mrpPaise: 0, adjustBps: 0, afterPricePaise: 110, afterMrpPaise: 0 },
    })
    const lines = [line('p', 'p1'), line('p', 'p2'), line('q', 'q1'), line('r', 'r1')]
    const now = new Map([
      ['p1', { pricePaise: 110, mrpPaise: 0 }],
      ['p2', { pricePaise: 120, mrpPaise: 0 }],
      ['q1', { pricePaise: 110, mrpPaise: 0 }],
    ])
    expect(revertible(lines, now)).toEqual({ back: [lines[2]], kept: 2 })
  })

  it('names the adjustment most changed products are on', () => {
    expect(standingOf([{ bps: 0, products: 9 }])).toBeNull()
    expect(standingOf([{ bps: 1000, products: 4 }])).toEqual({ netBps: 1000, products: 4, total: 4, isMixed: false })
    expect(standingOf([{ bps: 0, products: 9 }, { bps: 500, products: 1 }, { bps: -500, products: 3 }])).toEqual({
      ...{ netBps: -500, products: 3, total: 13, isMixed: true },
    })
  })
})

describe('a change a seller makes to an approved product', () => {
  it('waits for nothing when only the stock or "available" is different', () => {
    const counted = namedPacks([{ ...packs[0]!, stock: 2 }])
    expect(changesOf(live, { ...same, isAvailable: false, packs: counted })).toEqual({})
  })

  it('keeps only what is different, and gives a new pack an id', () => {
    const next = namedPacks([packs[0]!, { label: '1 l', pricePaise: 5800, mrpPaise: 0, stock: 4 }])
    const changes = changesOf(live, { ...same, name: 'Cow milk', packs: next })
    expect(Object.keys(changes)).toEqual(['name', 'packs'])
    expect(changes.packs?.[1]).toMatchObject({ label: '1 l', stock: 4 })
    expect(changes.packs?.[1]?.id).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('shows the seller the new values with the stock there is now, until it is turned down', () => {
    const changes = changesOf(live, { ...same, packs: [{ ...packs[0]!, pricePaise: 3100, stock: 1 }] })
    expect(withEdit(live, { status: 'pending', rejectionReason: '', changes }).packs[0]).toMatchObject({ pricePaise: 3100, stock: 8 })
    expect(withEdit(live, { status: 'rejected', rejectionReason: 'No', changes })).toBe(live)
  })

  it('is shown to the admin next to what is live', () => {
    const changes = changesOf(live, { ...same, categoryId: id(4), packs: [{ ...packs[0]!, pricePaise: 3100 }] })
    expect(describeEdit(live, changes, (c) => (c === id(3) ? 'Dairy' : 'Milk'))).toEqual([
      { field: 'categoryId', before: 'Dairy', after: 'Milk' },
      { field: 'packs', before: '500 ml ₹30 (MRP ₹32)', after: '500 ml ₹31 (MRP ₹32)' },
    ])
  })
})

describe('stock', () => {
  it('is low at its own level, or at the usual one', () => {
    expect(stockState(null, 5)).toBe('untracked')
    expect(stockState(0, null)).toBe('out')
    expect(stockState(5, null)).toBe('low')
    expect(stockState(6, null)).toBe('in')
    expect(stockState(20, 20)).toBe('low')
    expect(stockState(1, 0)).toBe('in')
  })

  it('never goes below 0, and starts counting when units are added', () => {
    expect(nextStock(3, { add: -10 })).toBe(0)
    expect(nextStock(null, { add: 10 })).toBe(10)
    expect(nextStock(7, { set: null })).toBeNull()
    expect(nextStock(7, {})).toBe(7)
    expect(() => nextStock(null, { add: -1 })).toThrow('Set a count first')
  })

  it('takes one way to change a count, for a pack that is named', () => {
    expect(stockChangeSchema.safeParse({ packId: id(1), set: 1, add: 1 }).success).toBe(false)
    expect(stockChangeSchema.safeParse({ set: 1 }).success).toBe(false)
    expect(stockChangeSchema.safeParse({ packId: id(1), set: -1 }).success).toBe(false)
    expect(stockChangeSchema.safeParse({ sku: 'A1', set: null, lowStockAt: 3 }).success).toBe(true)
  })
})

describe('what the admin saves', () => {
  it('leaves the stock out when it was not changed, and keeps the MRP rule', () => {
    const product = { storeId: id(2), categoryId: id(3), name: 'Milk', packs: [{ id: id(10), label: '500 ml', pricePaise: 3000 }] }
    expect(adminProductInputSchema.parse(product).packs[0]?.stock).toBeUndefined()
    expect(adminProductInputSchema.safeParse({ ...product, packs: [{ label: 'x', pricePaise: 3000, mrpPaise: 2000 }] }).success).toBe(false)
  })

  it('keeps the three built-in documents and names of their own', () => {
    expect(documentKey(' 2nd Shop licence! ')).toBe('d2nd_shop_licence')
    expect(signUpDocumentsSchema.safeParse(defaultDocuments).success).toBe(true)
    expect(signUpDocumentsSchema.safeParse(defaultDocuments.slice(1)).success).toBe(false)
    expect(signUpDocumentsSchema.safeParse([...defaultDocuments, defaultDocuments[0]]).success).toBe(false)
    expect(signUpDocumentsSchema.parse(defaultDocuments.map((d) => ({ ...d, isActive: false }))).some((d) => d.isRequired)).toBe(false)
  })
})
