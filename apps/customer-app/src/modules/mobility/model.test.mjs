import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fitTo, fromWorld, moved, onScreen, tilesOf, toWorld } from './map.ts'
import { boostChoices, distance, duration, recentPlaces, rupees, showDate, soonest, timesOf, toPaise } from './model.ts'

const indore = { latitude: 22.7196, longitude: 75.8577 }
const airport = { latitude: 22.7217, longitude: 75.8011 }
const screen = { height: 300, width: 360 }
const isNear = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`)

test('a place on the flat map leads back to the same place', () => {
  const back = fromWorld(toWorld(indore, 14), 14)
  isNear(back.latitude, indore.latitude)
  isNear(back.longitude, indore.longitude)
})

test('the picture of Indore is the one the map service has', () => {
  const { x, y } = toWorld(indore, 10)
  assert.deepEqual([Math.floor(x / 256), Math.floor(y / 256)], [727, 445])
})

test('fitting keeps every place on the screen', () => {
  const view = fitTo([indore, airport], screen)
  for (const point of [indore, airport]) {
    const { left, top } = onScreen(point, view, screen)
    assert.ok(left >= 55 && left <= 305 && top >= 55 && top <= 245)
  }
  isNear(onScreen(indore, fitTo([indore], screen), screen).left, 180, 1e-3)
})

test('the map follows the finger', () => {
  const view = { center: indore, zoom: 14 }
  const { left, top } = onScreen(indore, moved(view, 40, -25), screen)
  isNear(left, 220, 1e-3)
  isNear(top, 125, 1e-3)
})

test('the pictures cover the whole screen at any zoom', () => {
  for (const zoom of [11, 13.4, 15.6]) {
    const tiles = tilesOf({ center: indore, zoom }, screen)
    assert.ok(Math.min(...tiles.map((t) => t.left)) <= 0 && Math.min(...tiles.map((t) => t.top)) <= 0)
    assert.ok(Math.max(...tiles.map((t) => t.left + t.size)) >= screen.width)
    assert.ok(Math.max(...tiles.map((t) => t.top + t.size)) >= screen.height)
    assert.equal(new Set(tiles.map((t) => t.key)).size, tiles.length)
  }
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
