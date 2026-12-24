import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fitTo, onScreen, tilesOf } from './map.ts'

const size = { height: 400, width: 360 }
const pickup = { latitude: 22.7185, longitude: 75.8553 }
const drop = { latitude: 22.7533, longitude: 75.8937 }

test('a trip fits on the map, with the pickup at the bottom left', () => {
  const view = fitTo([pickup, drop], size)
  const [from, to] = [onScreen(pickup, view, size), onScreen(drop, view, size)]
  for (const { left, top } of [from, to]) {
    assert.ok(left >= 0 && left <= size.width && top >= 0 && top <= size.height)
  }
  assert.ok(from.left < to.left && from.top > to.top)
})

test('one place is in the middle and pictures cover the whole map', () => {
  const view = fitTo([pickup], size)
  const { left, top } = onScreen(pickup, view, size)
  assert.ok(Math.abs(left - 180) < 1 && Math.abs(top - 200) < 1)
  const tiles = tilesOf(view, size)
  assert.ok(Math.min(...tiles.map((tile) => tile.left)) <= 0 && Math.max(...tiles.map((tile) => tile.left + tile.size)) >= 360)
})
