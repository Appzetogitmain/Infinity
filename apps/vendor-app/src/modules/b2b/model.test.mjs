import assert from 'node:assert/strict'
import test from 'node:test'
import { dayAfter, formOf, groupOf, inputOf, needsMe, problemsOf, quantityProblem, toCount, toPaise } from './model.ts'

test('typed amounts and numbers', () => {
  assert.equal(toPaise('1,250.5'), 125050)
  assert.ok(Number.isNaN(toPaise('')))
  assert.ok(Number.isNaN(toPaise('1.234')))
  assert.ok(Number.isNaN(toCount('')))
  assert.equal(toCount('0'), 0)
})

const product = { isActive: true, leadDays: 2, moq: 100, pricePaise: 4550, soldCount: 0, tiers: [{ minQuantity: 500, pricePaise: 4500 }] }

test('price and minimum go through the form unchanged', () => {
  assert.deepEqual(inputOf(formOf(product)), { isActive: true, leadDays: 2, moq: 100, pricePaise: 4550, tiers: product.tiers })
})

test('goods that just arrived need a price before they are sold', () => {
  const form = formOf({ ...product, isActive: false, moq: 1, tiers: [] })
  assert.deepEqual([form.moq, form.price, form.isActive], ['', '', true])
  assert.ok(Number.isNaN(inputOf(form).pricePaise))
  assert.equal(formOf({ ...product, isActive: false }).isActive, false)
})

test('empty rows are dropped, half filled ones are not', () => {
  const input = inputOf({ ...formOf(product), tiers: [{ minQuantity: '', price: '' }, { minQuantity: '5', price: '' }] })
  assert.equal(input.tiers.length, 1)
})

test('buying from Infinity keeps to the minimum and the stock', () => {
  const item = { moq: 100, stock: 300, unit: 'piece' }
  assert.equal(quantityProblem(item, 100), '')
  assert.match(quantityProblem(item, 99), /minimum/)
  assert.match(quantityProblem(item, 301), /Only 300/)
  assert.match(quantityProblem({ ...item, stock: 50 }, 100), /Out of stock/)
})

test('a purchase waits for the supplier when money is due or goods are there', () => {
  assert.equal(needsMe({ duePaise: 5, status: 'accepted', transferStatus: 'none' }), true)
  assert.equal(needsMe({ duePaise: 5, status: 'accepted', transferStatus: 'submitted' }), false)
  assert.equal(needsMe({ duePaise: 0, status: 'arrived', transferStatus: 'none' }), true)
  assert.equal(needsMe({ duePaise: 0, status: 'packed', transferStatus: 'none' }), false)
})

test('problems, days and groups', () => {
  assert.deepEqual(problemsOf([{ message: 'A', path: ['tiers', 0, 'minQuantity'] }, { message: 'B', path: ['tiers'] }, { message: 'C', path: ['address', 'city'] }]), { 'address.city': 'C', tiers: 'A' })
  assert.equal(dayAfter(1, Date.parse('2027-01-30T20:00:00Z')), '2027-02-01')
  assert.deepEqual(['placed', 'accepted', 'paid', 'packed', 'arrived', 'delivered'].map(groupOf), ['todo', 'running', 'todo', 'todo', 'running', 'past'])
})
