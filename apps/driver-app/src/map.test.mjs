import assert from 'node:assert/strict'
import { test } from 'node:test'
import { boundsOf, decodePolyline, fitTo, onScreen, tilesOf, piecesOf } from './map.ts'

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

test('reads a road in the encoding of Google', () => {
  assert.deepEqual(decodePolyline('_p~iF~ps|U_ulLnnqC'), [
    { latitude: 38.5, longitude: -120.2 },
    { latitude: 40.7, longitude: -120.95 },
  ])
  assert.deepEqual(decodePolyline(''), [])
})

test('a road becomes joined pieces, without dots that lie on each other', () => {
  const view = { center: { latitude: 22.72, longitude: 75.86 }, zoom: 14 }
  const at = (longitude) => ({ latitude: 22.72, longitude })
  const pieces = piecesOf([at(75.86), at(75.860001), at(75.865), at(75.87)], view, { height: 400, width: 400 })
  assert.equal(pieces.length, 2)
  assert.ok(Math.abs(pieces[0].angle) < 1e-6 && pieces[0].length > 20)
})

test('the edges of the screen lie around its middle', () => {
  const { north, south, east, west } = boundsOf({ center: pickup, zoom: 14 }, size)
  assert.ok(north > pickup.latitude && south < pickup.latitude)
  assert.ok(east > pickup.longitude && west < pickup.longitude)
})
