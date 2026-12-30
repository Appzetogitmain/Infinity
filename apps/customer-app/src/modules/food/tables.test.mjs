import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as m from './tables.ts'

test('a table can be paid only between the bill and the payment', () => {
  const states = [['confirmed', 'none'], ['billed', 'due'], ['billed', 'paid'], ['cancelled_by_restaurant', 'not_needed']].map(([status, payment]) => ({ payment, status }))
  assert.deepEqual(states.map(m.isDue), [false, true, false, false])
  assert.deepEqual(states.map(m.isOpenTable), [true, true, false, false])
  assert.deepEqual(states.map((state) => m.tableWords(state)[0]), ['Confirmed', 'Bill ready', 'Paid', 'Cancelled'])
})

test('only what is missing is added to the wallet, and at least ten rupees', () => {
  assert.deepEqual([m.toAdd(31_416, 31_416), m.toAdd(31_416, 0), m.toAdd(31_416, 31_400), m.toAdd(5_000, 90_000)], [0, 31_416, 1_000, 0])
})

test('places are found by name, area and food, and the most rated ones come first', () => {
  const place = (name, area, cuisines, rating, ratingCount) => ({ dining: { rating, ratingCount }, restaurant: { area, city: 'Indore', cuisines, name } })
  const all = [place('Asha', 'Palasia', ['Chaat'], 5, 1), place('Bina', 'Rajwada', ['Pizza'], 4, 9), place('Chand', 'Palasia', ['Thali'], 4.5, 9)]
  const names = (places) => places.map(({ restaurant }) => restaurant.name)
  assert.deepEqual([names(m.findPlaces(all, ' PALASIA ')), names(m.findPlaces(all, 'pizza')), names(m.findPlaces(all, 'zzz'))], [['Asha', 'Chand'], ['Bina'], []])
  assert.deepEqual(names(m.trending(all, 2)), ['Chand', 'Bina'])
  assert.deepEqual(names(all), ['Asha', 'Bina', 'Chand'])
})

test('days and times of a table', () => {
  assert.deepEqual(m.nextDays(new Date(2026, 11, 30, 23)).map(m.dateOf).slice(0, 3), ['2026-12-30', '2026-12-31', '2027-01-01'])
  assert.deepEqual(m.halfHours({ closeTime: '12:30', openTime: '11:00' }), ['11:00', '11:30', '12:00'])
  assert.deepEqual(m.halfHours({ closeTime: '00:30', openTime: '23:00' }), ['23:00', '23:30', '00:00'])
  assert.deepEqual([m.soon(new Date(2026, 0, 1, 18, 20)), m.soon(new Date(2026, 0, 1, 23, 5))], ['20:00', '01:00'])
  assert.deepEqual([m.clock12('00:30'), m.clock12('12:00'), m.clock12('23:05')], ['12:30 AM', '12:00 PM', '11:05 PM'])
})
