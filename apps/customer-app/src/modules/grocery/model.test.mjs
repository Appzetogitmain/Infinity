import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as m from './model.ts'

const pack = { id: 'p1', label: '500 ml', pricePaise: 3000, mrpPaise: 3300, stock: 3 }
const milk = { id: 'milk', name: 'Milk', image: '', packs: [pack, { ...pack, id: 'p2', label: '1 L', stock: 0 }] }

test('adds the same pack to one line, up to the stock', () => {
  const lines = m.addLine(m.addLine([], m.toLine(milk, pack, 2)), m.toLine(milk, pack, 2))
  assert.equal(lines.length, 1)
  assert.equal(m.countOf(lines), 3)
  assert.equal(m.totalOf(lines), 9000)
})

test('steps between nothing and the stock', () => {
  const lines = [m.toLine(milk, pack, 3)]
  assert.equal(m.stepLine(lines, 'p1', 1)[0].quantity, 3)
  assert.equal(m.stepLine(lines, 'p1', -1)[0].quantity, 2)
  assert.deepEqual(m.stepLine([m.toLine(milk, pack)], 'p1', -1), [])
})

test('knows discounts and what is sold out', () => {
  assert.equal(m.offOf(pack), 9)
  assert.equal(m.offOf({ ...pack, mrpPaise: 0 }), 0)
  assert.equal(m.isSoldOut(milk), false)
  assert.equal(m.isSoldOut({ ...milk, packs: [{ ...pack, stock: 0 }] }), true)
})

test('orders again only what is in stock', () => {
  const order = { lines: [{ productId: 'milk', packId: 'p1', name: 'Milk', quantity: 9 }, { productId: 'milk', packId: 'p2', name: 'Milk 1 L', quantity: 1 }] }
  const { lines, missing } = m.reorder(order, [milk])
  assert.equal(lines[0].quantity, 3)
  assert.deepEqual(missing, ['Milk 1 L'])
})

test('filters and sorts products', () => {
  const product = (id, pricePaise, mrpPaise, stock = null) => ({ id, name: id, brand: '', isAvailable: true, packs: [{ id, label: '1', pricePaise, mrpPaise, stock }] })
  const list = [product('rice', 12000, 15000), product('salt', 2000, 2000), product('oil', 30000, 40000, 0)]
  const none = m.noFilters
  assert.deepEqual(m.applyFilters(list, { ...none, sort: 'low' }).map((p) => p.id), ['salt', 'rice', 'oil'])
  assert.deepEqual(m.applyFilters(list, { ...none, sort: 'disc' }).map((p) => p.id), ['oil', 'rice', 'salt'])
  assert.deepEqual(m.applyFilters(list, { ...none, band: 'u50' }).map((p) => p.id), ['salt'])
  assert.deepEqual(m.applyFilters(list, { ...none, minOff: 25 }).map((p) => p.id), ['oil'])
  assert.deepEqual(m.applyFilters(list, { ...none, inStock: true }).map((p) => p.id), ['rice', 'salt'])
  assert.equal(m.filterCount({ ...none, sort: 'low', inStock: true }), 2)
})
