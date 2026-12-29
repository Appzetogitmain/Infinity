import assert from 'node:assert/strict'
import test from 'node:test'
import { dayAfter, formOf, groupOf, inputOf, problemsOf, toCount, toPaise } from './model.ts'

test('typed amounts and numbers', () => {
  assert.equal(toPaise('1,250.5'), 125050)
  assert.ok(Number.isNaN(toPaise('')))
  assert.ok(Number.isNaN(toPaise('1.234')))
  assert.ok(Number.isNaN(toCount('')))
  assert.equal(toCount('0'), 0)
})

test('a product goes through the form unchanged', () => {
  const product = { brand: 'B', categoryId: 'c', description: '', gstPercent: 5, hsn: '1006', images: [], isActive: true, leadDays: 2, moq: 100, name: 'Rice', pricePaise: 4550, specs: [{ label: 'Grade', value: 'A' }], stock: 0, tiers: [{ minQuantity: 500, pricePaise: 4500 }], unit: 'kg' }
  assert.deepEqual(inputOf(formOf(product), []), product)
})

test('empty rows are dropped, half filled ones are not', () => {
  const form = { ...formOf(), specs: [{ label: '', value: ' ' }], tiers: [{ minQuantity: '', price: '' }, { minQuantity: '5', price: '' }] }
  const input = inputOf(form, [])
  assert.equal(input.specs.length, 0)
  assert.equal(input.tiers.length, 1)
})

test('problems, days and groups', () => {
  assert.deepEqual(problemsOf([{ message: 'A', path: ['tiers', 0, 'minQuantity'] }, { message: 'B', path: ['tiers'] }, { message: 'C', path: ['address', 'city'] }]), { 'address.city': 'C', tiers: 'A' })
  assert.equal(dayAfter(1, Date.parse('2027-01-30T20:00:00Z')), '2027-02-01')
  assert.deepEqual(['placed', 'accepted', 'paid', 'delivered'].map(groupOf), ['todo', 'running', 'todo', 'past'])
})
