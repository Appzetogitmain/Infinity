import assert from 'node:assert/strict'
import { test } from 'node:test'
import { amPm, byCategory, clock, timeOn } from './times.ts'

const day = '2027-01-05T00:00:00'

test('a slot becomes a time, written in 24 or in 12 hours', () => {
  assert.equal(clock(timeOn(day, '14:30')), '14:30')
  assert.equal(clock(timeOn(day, '02:30 PM')), '14:30')
  assert.equal(clock(timeOn(day, '12:00 AM')), '00:00')
  assert.equal(clock(timeOn(day, '12:15 PM')), '12:15')
  assert.equal(new Date(timeOn(day, '09:00')).getDate(), 5)
})

test('an hour in words', () => {
  assert.deepEqual([0, 9, 12, 18.5, 24].map((hour) => amPm(hour * 60)), ['12:00 AM', '09:00 AM', '12:00 PM', '06:30 PM', '12:00 AM'])
})

test('each category of the cart is a booking of its own', () => {
  const lines = [{ categoryId: 'a', n: 1 }, { categoryId: 'b', n: 2 }, { categoryId: 'a', n: 3 }]
  assert.deepEqual(byCategory(lines).map((group) => group.map((line) => line.n)), [[1, 3], [2]])
})
