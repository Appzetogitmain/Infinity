import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as m from './model.ts'

const plain = {
  id: 'dosa', name: 'Dosa', foodType: 'veg', pricePaise: 12000, minQuantity: 1, maxQuantity: 3,
  isAvailable: true, variants: [], addons: [{ id: 'dip', name: 'Dip', pricePaise: 1500 }],
}
const sized = {
  ...plain, id: 'pizza', name: 'Pizza', pricePaise: 0, minQuantity: 1, maxQuantity: 0, addons: [],
  variants: [
    { id: 's', name: 'Small', pricePaise: 9900, minQuantity: 2, maxQuantity: null },
    { id: 'l', name: 'Large', pricePaise: 19950, minQuantity: null, maxQuantity: null },
  ],
}

test('prices look like rupees', () => {
  assert.equal(m.rupees(12000), '₹120')
  assert.equal(m.rupees(12345678), '₹1,23,456.78')
  assert.equal(m.rupees(-35), '−₹0.35')
})

test('the same choice is one line, another choice is a new one', () => {
  let lines = m.addLine([], m.toLine(plain, null, [], 1))
  lines = m.addLine(lines, m.toLine(plain, null, ['dip'], 1))
  lines = m.addLine(lines, m.toLine(plain, null, ['dip'], 1))
  assert.deepEqual(lines.map((l) => [l.quantity, l.unitPaise]), [[1, 12000], [2, 13500]])
  assert.equal(m.countOf(lines), 3)
  assert.equal(m.totalOf(lines), 39000)
})

test('a line keeps to its limits', () => {
  let lines = [m.toLine(plain, null, [], 3)]
  assert.equal(m.stepLine(lines, lines[0].key, 1)[0].quantity, 3)
  assert.equal(m.addLine(lines, m.toLine(plain, null, [], 2))[0].quantity, 3)
  lines = [m.toLine(sized, 's', [], 1)]
  assert.equal(lines[0].quantity, 2)
  assert.deepEqual(m.stepLine(lines, lines[0].key, -1), [])
  assert.equal(m.lowestPrice(sized), 9900)
})

test('ordering again uses today’s menu and names what is gone', () => {
  const menu = { categories: [{ items: [plain, sized, { ...plain, id: 'idli', name: 'Idli', isAvailable: false }] }] }
  const { lines, missing } = m.reorder(
    {
      lines: [
        { itemId: 'dosa', name: 'Dosa', variantName: '', quantity: 2, addons: [{ name: 'Dip' }] },
        { itemId: 'pizza', name: 'Pizza', variantName: 'Large', quantity: 1, addons: [] },
        { itemId: 'pizza', name: 'Pizza', variantName: 'Medium', quantity: 1, addons: [] },
        { itemId: 'idli', name: 'Idli', variantName: '', quantity: 1, addons: [] },
        { itemId: 'gone', name: 'Vada', variantName: '', quantity: 1, addons: [] },
      ],
    },
    menu
  )
  assert.deepEqual(lines.map((l) => [l.name, l.variantName, l.quantity, l.unitPaise]), [
    ['Dosa', '', 2, 13500],
    ['Pizza', 'Large', 1, 19950],
  ])
  assert.deepEqual(missing, ['Pizza', 'Idli', 'Vada'])
})

test('offers and orders are put in words', () => {
  const offer = { code: 'A', discountType: 'percent', percentBps: 1000, flatPaise: 0, maxDiscountPaise: 5000, minOrderPaise: 20000, isFirstOrderOnly: true, endsAt: null }
  assert.equal(m.describeOffer(offer), '10% off up to ₹50 on orders of ₹200 or more on your first order')
  assert.equal(m.stepOf('picked_up'), 3)
  assert.equal(m.stepOf('cancelled_by_admin'), -1)
  assert.ok(m.isLive('created') && !m.isLive('delivered') && !m.isLive('cancelled_by_customer'))
})

test('a takeaway is collected, not delivered', () => {
  assert.equal(m.stepsOf(true)[m.stepOf('ready_for_pickup', true)], 'Ready to collect')
  assert.equal(m.stepsOf(true)[m.stepOf('delivered', true)], 'Collected')
  assert.equal(m.stepsOf(false)[m.stepOf('ready_for_pickup')], 'Being prepared')
  assert.match(m.describeStatus('ready_for_pickup', true), /Collect it from the restaurant/)
  assert.match(m.describeStatus('preparing', true), /being prepared/)
  assert.equal(m.describeStatus('cancelled_by_restaurant', true), 'The restaurant cancelled this order')
  const pay = (paymentMethod, paymentStatus, isTakeaway) => m.describePayment({ isTakeaway, paymentMethod, paymentStatus })
  assert.deepEqual(pay('cash', 'due', true), { state: 'Pay at the restaurant', way: 'Cash' })
  assert.deepEqual(pay('cash', 'due', false), { state: 'Pay on delivery', way: 'Cash' })
  assert.deepEqual(pay('wallet', 'paid', false), { state: 'Paid', way: 'Wallet' })
})

test('ratings and big numbers are short', () => {
  assert.deepEqual([4.5, 4, 0].map((rating) => m.ratingOf({ rating })), ['4.5', '4.0', 'New'])
  assert.deepEqual([0, 999, 1000, 2141].map(m.shortCount), ['0', '999', '1K', '2.1K'])
})

test('dishes are put under their restaurant', () => {
  const dish = (name, id) => ({ name, shop: { id } })
  const groups = m.byShop([dish('tea', 'a'), dish('idli', 'b'), dish('samosa', 'a')])
  assert.deepEqual(groups.map((dishes) => dishes.map(({ name }) => name)), [['tea', 'samosa'], ['idli']])
  assert.deepEqual(m.byShop([]), [])
})

test('restaurants are timed, filtered and sorted for the first page', () => {
  const shop = (id, more) => ({ id, isOpen: true, prepMinutes: 25, distanceKm: 2, rating: 0, ...more })
  assert.equal(m.timeOf(shop('a')), '30-35 min') // 25 to cook and 5 to ride
  assert.equal(m.timeOf(shop('a', { distanceKm: null })), '25-30 min')
  assert.equal(m.distanceOf(2.04), '2 km')
  assert.equal(m.distanceOf(2.44), '2.4 km')

  const shops = [
    shop('near'),
    shop('far', { distanceKm: 9, prepMinutes: 5, rating: 4.5 }),
    shop('slow', { distanceKm: 1, prepMinutes: 60, rating: 4 }),
    shop('closed', { distanceKm: 0.5, isOpen: false, prepMinutes: 5, rating: 5 }),
  ]
  const pick = (on, sort = 'best') => m.pickShops(shops, on, sort, new Set(['far', 'slow']), new Set(['near'])).map(({ id }) => id)
  assert.deepEqual(pick([]), ['near', 'far', 'slow', 'closed'])
  assert.deepEqual(pick(['near']), ['near'])
  assert.deepEqual(pick(['cheap', 'rated']), ['far', 'slow'])
  assert.deepEqual(pick(['fresh', 'open']), ['far', 'slow'])
  // A closed one is always last, also when it is the nearest, the fastest and the best.
  assert.deepEqual(pick([], 'near'), ['slow', 'near', 'far', 'closed'])
  assert.deepEqual(pick([], 'fast'), ['far', 'near', 'slow', 'closed'])
  assert.deepEqual(pick([], 'rated'), ['far', 'slow', 'near', 'closed'])
  assert.equal(shops[0].id, 'near') // the list itself is left alone
})
