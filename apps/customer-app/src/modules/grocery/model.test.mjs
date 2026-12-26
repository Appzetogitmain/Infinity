import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as m from './model.ts'

test('an online order waits for its payment, and a cancelled one says where the money is', () => {
  const order = (paymentMethod, paymentStatus, status = 'created') => ({ paymentMethod, paymentStatus, status })
  assert.equal(m.isUnpaid(order('online', 'due')), true)
  assert.equal(m.isUnpaid(order('online', 'paid')), false)
  assert.equal(m.isUnpaid(order('cash', 'due')), false)
  assert.equal(m.describeOrder(order('online', 'due')), 'Waiting for your payment')
  assert.equal(m.describeOrder(order('cash', 'due')), 'Waiting for the store to accept')
  assert.deepEqual(m.paymentOf(order('cash', 'due')), ['Cash on delivery', 'Pay on delivery'])
  assert.deepEqual(m.paymentOf(order('online', 'refunded', 'cancelled_by_customer')), ['Online', 'The money is back in your wallet'])
  assert.deepEqual(m.paymentOf(order('online', 'not_needed', 'cancelled_by_admin')), ['Online', 'Nothing to pay'])
})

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
  const product = (id, pricePaise, mrpPaise, stock = null) => ({ product: { id, name: id, brand: '', isAvailable: true, packs: [{ id, label: '1', pricePaise, mrpPaise, stock }] } })
  const list = [product('rice', 12000, 15000), product('salt', 2000, 2000), product('oil', 30000, 40000, 0)]
  const none = m.noFilters
  assert.deepEqual(m.applyFilters(list, { ...none, sort: 'low' }).map(({ product }) => product.id), ['salt', 'rice', 'oil'])
  assert.deepEqual(m.applyFilters(list, { ...none, sort: 'disc' }).map(({ product }) => product.id), ['oil', 'rice', 'salt'])
  assert.deepEqual(m.applyFilters(list, { ...none, band: 'u50' }).map(({ product }) => product.id), ['salt'])
  assert.deepEqual(m.applyFilters(list, { ...none, minOff: 25 }).map(({ product }) => product.id), ['oil'])
  assert.deepEqual(m.applyFilters(list, { ...none, inStock: true }).map(({ product }) => product.id), ['rice', 'salt'])
  assert.equal(m.filterCount({ ...none, sort: 'low', inStock: true }), 2)
})

const store = (id, extra = {}) => ({ id, isOpen: true, name: id, ...extra })
const item = (id, name, { brand = '', categoryId = 'c1', mrpPaise = 10000, pricePaise = 10000, stock = null } = {}) => ({
  id,
  brand,
  categoryId,
  image: '',
  isAvailable: true,
  name,
  packs: [{ id: `${id}-pack`, label: '1 kg', mrpPaise, pricePaise, stock }],
})
const near = [
  { categories: [{ id: 'c1', name: 'Atta, Rice & Dal' }], products: [item('a', 'Aashirvaad Atta'), item('b', 'Basmati Rice', { stock: 0 })], store: store('first') },
  { categories: [{ id: 'c1', name: 'Atta, Rice & Dal' }], products: [item('c', 'aashirvaad atta'), item('d', 'Eggs', { categoryId: 'c2' })], store: store('second') },
]

test('lists what can be bought, the nearest store first and nothing twice', () => {
  const items = m.itemsOf(near)
  assert.deepEqual(items.map(({ product, store, aisle }) => [product.id, store.id, aisle]), [['a', 'first', 'Atta, Rice & Dal'], ['d', 'second', '']])
})

test('puts every category under a heading, also one it does not know', () => {
  const names = ['Fruits & Vegetables', 'Groceries', 'Dairy, Bread & Eggs', 'Atta, Rice & Dal', 'Oil, Ghee & Masala', 'Snacks & Biscuits', 'Beverages', 'Personal Care', 'Cleaning & Household', 'Baby & Pet Care', 'Sweets & Chocolates', 'Zebra']
  const groups = Object.fromEntries(m.groupAisles(names.map((name) => ({ name }))).map(({ title, aisles }) => [title, aisles.map(({ name }) => name)]))
  assert.deepEqual(groups, {
    'Beauty & Personal Care': ['Personal Care', 'Baby & Pet Care'],
    'Grocery & Kitchen': ['Fruits & Vegetables', 'Groceries', 'Dairy, Bread & Eggs', 'Atta, Rice & Dal', 'Oil, Ghee & Masala', 'Zebra'],
    'Household Essentials': ['Cleaning & Household'],
    'Snacks & Drinks': ['Snacks & Biscuits', 'Beverages', 'Sweets & Chocolates'],
  })
})

test('says how much is off, or the lowest price when that is little', () => {
  assert.equal(m.dealOf([]), undefined)
  assert.deepEqual(m.dealOf([item('a', 'A'), item('b', 'B', { mrpPaise: 20000 })]), { off: 50 })
  assert.deepEqual(m.dealOf([item('a', 'A'), item('b', 'B', { pricePaise: 9800 })]), { fromPaise: 9800 })
})

test('finds by name first, then by brand and category, also for more than one', () => {
  const items = m.itemsOf([{ ...near[0], products: [item('dal', 'Toor Dal'), item('x', 'Fresh Egg Tray'), item('atta', 'Atta Chakki'), item('y', 'Whole Wheat', { brand: 'Atta King' })] }])
  assert.deepEqual(m.findItems(items, 'atta').map(({ product }) => product.id), ['atta', 'y', 'dal', 'x'])
  assert.deepEqual(m.findItems(items, ' eggs ').map(({ product }) => product.id), ['x'])
  assert.deepEqual(m.findItems(items, ''), [])
})
