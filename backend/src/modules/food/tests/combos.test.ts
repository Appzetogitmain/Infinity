import { describe, expect, it } from 'vitest'
import { comboInputSchema } from '@contracts/food/combos'
import { comboProblems, linesProblem, mergeLines, separateTotal, unitPrice, type ComboDish } from '../combos'
import { shelfPrice, sizesProblem } from '../menu.rules'

const burger: ComboDish = { name: 'Burger', pricePaise: 12_000, sizes: [], isOnMenu: true, isAvailable: true }
const pizza: ComboDish = {
  name: 'Pizza',
  pricePaise: 20_000,
  sizes: [{ name: 'Half', pricePaise: 20_000 }, { name: 'Full', pricePaise: 35_000 }],
  isOnMenu: true,
  isAvailable: true,
}
const dishes = new Map([['b', burger], ['p', pizza]])
const line = (itemId: string, quantity = 1, sizeName = '') => ({ itemId, quantity, sizeName })
const lines = [line('b', 2), line('p', 1, 'Full')]

describe('combos', () => {
  it('adds up the same dish and size, and keeps two sizes apart', () => {
    expect(mergeLines([line('b'), line('p', 1, 'Half'), line('b', 2), line('p', 1, 'Full')])).toEqual([
      line('b', 3),
      line('p', 1, 'Half'),
      line('p', 1, 'Full'),
    ])
  })
  it('needs two different dishes and has a most', () => {
    expect(linesProblem([line('p', 1, 'Half'), line('p', 1, 'Full')])).toMatch('at least 2')
    expect(linesProblem([line('b', 19), line('p', 2)])).toMatch('at most 20 items')
    expect(linesProblem(Array.from({ length: 11 }, (_, i) => line(String(i))))).toMatch('at most 10 dishes')
    expect(linesProblem(lines)).toBeUndefined()
  })
  it('counts what the dishes cost one by one', () => {
    expect(separateTotal(lines, dishes)).toBe(59_000)
    expect(unitPrice(pizza, '')).toBeUndefined()
    expect(unitPrice(burger, 'Half')).toBeUndefined()
  })
  it('says why a combo cannot be sold', () => {
    const state = (change: Partial<ComboDish>, price = 50_000) => comboProblems(lines, price, new Map([['b', { ...burger, ...change }], ['p', pizza]]))
    expect(state({})).toEqual([])
    expect(state({ isAvailable: false })).toEqual(['Burger: switched off'])
    expect(state({ isOnMenu: false })).toEqual(['Burger: no longer on the menu'])
    expect(state({ sizes: pizza.sizes })).toEqual(['Burger: it is sold in sizes now'])
    expect(state({}, 59_000)).toHaveLength(1)
    expect(comboProblems([line('p', 1, 'Large')], 1, dishes)).toEqual(['Pizza: the size "Large" is gone'])
    expect(comboProblems([line('gone')], 1, dishes)).toEqual(['A dish: no longer on the menu'])
  })
  it('does not end before it starts', () => {
    const id = '019b0000-0000-7000-8000-000000000001'
    const combo = { restaurantId: id, name: 'Lunch', pricePaise: 100, lines: [] }
    expect(comboInputSchema.safeParse({ ...combo, startsAt: '2027-01-02T00:00:00.000Z', endsAt: '2027-01-01T00:00:00.000Z' }).success).toBe(false)
    expect(comboInputSchema.safeParse({ ...combo, endsAt: '2027-01-01T00:00:00.000Z' }).success).toBe(true)
  })
})

describe('dishes', () => {
  it('judges a dish with sizes on its cheapest one', () => {
    expect(shelfPrice({ pricePaise: 9_900, variants: [] })).toBe(9_900)
    expect(shelfPrice({ pricePaise: 9_900, variants: pizza.sizes })).toBe(20_000)
  })
  it('wants a different name for every size', () => {
    expect(sizesProblem([{ name: 'Half' }, { name: 'half' }])).toBeDefined()
    expect(sizesProblem([{ name: 'Half' }, { name: 'Full' }])).toBeUndefined()
  })
})
