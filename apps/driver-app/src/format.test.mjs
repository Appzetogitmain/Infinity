import assert from 'node:assert/strict'
import test from 'node:test'
import { distance, rupees, showDate, sumUp, toPaise, placeParts } from './format.ts'

test('prices', () => {
  assert.equal(rupees(123_450), '₹1,234.50')
  assert.equal(rupees(-20_000), '−₹200')
  assert.equal(toPaise('99.5'), 9_950)
  for (const text of ['', 'abc', '-5']) assert.equal(toPaise(text), 0)
})

test('distances', () => {
  assert.equal(distance(167), '170 m')
  assert.equal(distance(5_270), '5.3 km')
})

test('dates', () => {
  const now = new Date(2026, 11, 24, 9, 0)
  const at = (day, hour) => new Date(2026, 11, day, hour, 5).toISOString()
  assert.equal(showDate(at(24, 0), now), 'Today, 12:05 am')
  assert.equal(showDate(at(23, 13), now), 'Yesterday, 1:05 pm')
  assert.equal(showDate(at(20, 12), now), 'Sun, 20 Dec, 12:05 pm')
})

test('earnings of today and the last 7 days', () => {
  const now = new Date(2026, 11, 24, 9, 0)
  const at = (day, paise) => ({ at: new Date(2026, 11, day, 1).toISOString(), paise })
  assert.deepEqual(sumUp([at(24, 100), at(23, 20), at(18, 3), at(17, 4_000)], now), {
    today: { count: 1, paise: 100 },
    week: { count: 3, paise: 123 },
  })
})

test('an address starts with the part a driver looks for', () => {
  assert.deepEqual(placeParts('Vijay Nagar Square, Indore, 452010'), { name: 'Vijay Nagar Square', rest: 'Indore, 452010' })
  assert.deepEqual(placeParts('12, MG Road, Indore'), { name: '12, MG Road', rest: 'Indore' })
  assert.deepEqual(placeParts('Flat 402, Shree Residency, Indore'), { name: 'Flat 402, Shree Residency', rest: 'Indore' })
  assert.deepEqual(placeParts('Plot 9B, Scheme 54, Indore'), { name: 'Plot 9B, Scheme 54', rest: 'Indore' })
  assert.deepEqual(placeParts('House of Pizza, Indore'), { name: 'House of Pizza', rest: 'Indore' })
  assert.deepEqual(placeParts('Palasia'), { name: 'Palasia', rest: '' })
  assert.deepEqual(placeParts(''), { name: '', rest: '' })
})
