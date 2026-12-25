import assert from 'node:assert/strict'
import { test } from 'node:test'
import { between, boundsOf, circleAround, decodePolyline, metresBetween } from './map.ts'
import { boostChoices, distance, duration, priceStops, recentPlaces, rentalPrice, rupees, showDate, soonest, timesOf, toPaise } from './model.ts'

const indore = { latitude: 22.7196, longitude: 75.8577 }
const airport = { latitude: 22.7217, longitude: 75.8011 }

test('a road of Google becomes its points', () => {
  // The example in the documentation of the format.
  assert.deepEqual(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@'), [
    { latitude: 38.5, longitude: -120.2 },
    { latitude: 40.7, longitude: -120.95 },
    { latitude: 43.252, longitude: -126.453 },
  ])
  assert.deepEqual(decodePolyline(''), [])
  assert.equal(decodePolyline('_p~iF~ps|U_ulL').length, 1) // cut off
})

test('the map shows every place and the streets around one', () => {
  const [west, south, east, north] = boundsOf([indore, airport])
  for (const { latitude, longitude } of [indore, airport]) {
    assert.ok(longitude >= west && longitude <= east && latitude >= south && latitude <= north)
  }
  const [w, s, e, n] = boundsOf([indore])
  assert.ok(e > w && n > s)
  assert.ok(Math.abs((w + e) / 2 - indore.longitude) < 1e-9)
})

test('metres on the ground', () => {
  assert.ok(Math.abs(metresBetween(indore, airport) - 5_815) < 30)
  for (const [longitude, latitude] of circleAround(indore, 500)) {
    assert.ok(Math.abs(metresBetween(indore, { latitude, longitude }) - 500) < 2)
  }
  assert.deepEqual(between(indore, airport, 0), indore)
})

test('own prices stay in the range and hold the normal one', () => {
  const stops = priceStops({ maxPaise: 24000, minPaise: 16000, stepPaise: 1000 }, 18700)
  assert.deepEqual([stops[0], stops.at(-1)], [16000, 24000])
  assert.ok(stops.includes(18700) && stops.includes(19700) && stops.includes(17700))
  assert.deepEqual(stops, [...stops].sort((a, b) => a - b))
})

test('a rental kept longer costs every started hour', () => {
  const hours6 = { extraHourPaise: 15000, hours: 6, pricePaise: 90000 }
  const from = new Date('2026-12-24T04:30:00Z')
  const after = (hours) => new Date(from.getTime() + hours * 3_600_000)
  assert.equal(rentalPrice(hours6, from, after(6)), 90000)
  assert.equal(rentalPrice(hours6, from, after(4)), 90000)
  assert.equal(rentalPrice(hours6, from, after(7.5)), 120000)
})

test('prices, distances and times', () => {
  assert.equal(rupees(18700), '₹187')
  assert.equal(rupees(-2805), '−₹28.05')
  assert.equal(toPaise('12.5'), 1250)
  assert.equal(toPaise('abc'), 0)
  assert.equal(distance(6846), '6.8 km')
  assert.equal(distance(343), '340 m')
  assert.equal(duration(125), '2 h 5 min')
})

test('times to choose from start after the earliest one', () => {
  const now = new Date(2026, 11, 24, 23, 20)
  const first = soonest(35, now)
  assert.equal(showDate(first, now), 'Tomorrow, 12:00 am')
  assert.equal(timesOf(now, now).length, 2)
  assert.equal(timesOf(first, first).length, 96)
})

test('a higher price is offered only above the one already given', () => {
  assert.deepEqual(boostChoices(18700, 0), [1500, 3500, 5500, 9000])
  assert.deepEqual(boostChoices(18700, 3500), [5500, 9000])
})

test('recent places have no repeats', () => {
  const places = ['A', 'B', 'A', 'C'].map((address) => ({ ...indore, address }))
  assert.deepEqual(recentPlaces(places, 2).map((p) => p.address), ['A', 'B'])
})
