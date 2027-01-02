import assert from 'node:assert/strict'
import test from 'node:test'
import { answerLeft, keepOrder } from './requests.ts'

test('a new request goes to the end and the others stay where they are', () => {
  assert.deepEqual(keepOrder([], ['a', 'b']), ['a', 'b'])
  assert.deepEqual(keepOrder(['a', 'b'], ['c', 'b', 'a']), ['a', 'b', 'c'])
  assert.deepEqual(keepOrder(['a', 'b', 'c'], ['c', 'a']), ['a', 'c'])
  assert.deepEqual(keepOrder(['a'], []), [])
})

test('an unchanged list is the same list, so nothing is drawn again', () => {
  const before = ['a', 'b']
  assert.equal(keepOrder(before, ['b', 'a']), before)
})

test('a delivery request counts down from 60 seconds and never below 0', () => {
  const at = '2026-12-31T10:00:00.000Z'
  const after = (seconds) => answerLeft(at, Date.parse(at) + seconds * 1000)
  assert.deepEqual([-5, 0, 0.5, 59.5, 60, 500].map(after), [60, 60, 60, 1, 0, 0])
})
