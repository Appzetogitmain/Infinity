import assert from 'node:assert/strict'
import test from 'node:test'
import { linePath, niceScale, shortRupees } from './chartMath.ts'

test('the scale of a graph has round numbers and holds the highest value', () => {
  assert.deepEqual(niceScale(3), { step: 1, top: 4 })
  assert.deepEqual(niceScale(37), { step: 10, top: 40 })
  assert.deepEqual(niceScale(90), { step: 25, top: 100 })
  // Money in paise: a step is never less than a rupee, and never a part of one.
  assert.deepEqual(niceScale(0, 4, 100), { step: 100, top: 400 })
  assert.deepEqual(niceScale(900, 4, 100), { step: 500, top: 2000 })
  assert.deepEqual(niceScale(1_234_500, 4, 100), { step: 500_000, top: 2_000_000 })
})

test('money beside a graph is short', () => {
  assert.equal(shortRupees(0), '₹0')
  assert.equal(shortRupees(25_000), '₹250')
  assert.equal(shortRupees(150_000), '₹1.5k')
  assert.equal(shortRupees(20_000_000), '₹2L')
  assert.equal(shortRupees(1_500_000_000), '₹1.5Cr')
})

test('the line starts at the first point and stays level at each one', () => {
  assert.equal(linePath([]), '')
  assert.equal(linePath([{ x: 0, y: 10 }, { x: 10, y: 0 }]), 'M0,10 C5,10 5,0 10,0')
})
