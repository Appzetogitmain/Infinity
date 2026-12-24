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
