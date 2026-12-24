import assert from 'node:assert/strict'
import { test } from 'node:test'

// The JS engine of the phones has none. pbf 5 needs it, so stay on 4.
delete globalThis.TextDecoder
const { default: Pbf } = await import('pbf')
const { metresBetween, named, readTile, showDistance, tilesAround, titleOf, toPlace } = await import(
  './places.ts'
)

const point = { latitude: 22.7196, longitude: 75.8577 }
const split = (line) => {
  const { name, address } = toPlace(line, point)
  return [name, address]
}

test('an address is split into a name and the rest', () => {
  for (const [line, name, address] of [
    ['Jhabua Tower, RNT Marg, Indore, Madhya Pradesh 452001, India', 'Jhabua Tower', 'RNT Marg, Indore, Madhya Pradesh'],
    ['PV94+XGR, Chhoti Gwaltoli, Indore, Madhya Pradesh 452001, India', 'Chhoti Gwaltoli', 'Indore, Madhya Pradesh'],
    ['PV94+XG Indore, Madhya Pradesh, India', 'Indore', 'Madhya Pradesh'],
    ['12/3, RNT Marg, Indore, Indore, Madhya Pradesh 452001, India', '12/3, RNT Marg', 'Indore, Madhya Pradesh'],
    ['Indore', 'Indore', ''],
    ['', '', ''],
  ]) assert.deepEqual(split(line), [name, address], line)
})

test('a known name replaces the first part only when that says the same', () => {
  const line = 'Central Mall, RNT Marg, Indore, Madhya Pradesh 452001, India'
  assert.equal(named('Central Mall', line, point).address, 'RNT Marg, Indore, Madhya Pradesh')
  assert.equal(named('Cafe', line, point).address, 'Central Mall, RNT Marg, Indore, Madhya Pradesh')
})

test('distances', () => {
  const north = { ...point, latitude: point.latitude + 0.001 }
  assert.ok(Math.abs(metresBetween(point, north) - 111.2) < 0.2)
  assert.equal(showDistance(22.4), '22 m')
  assert.equal(showDistance(997), '1.0 km')
})

test('the next tile is only added near the edge', () => {
  assert.deepEqual(tilesAround({ latitude: 0.011, longitude: 0.011 }), [{ x: 8192, y: 8191 }])
  assert.equal(tilesAround({ latitude: 0.001, longitude: 0.011 }).length, 2)
  assert.equal(tilesAround({ latitude: 0.001, longitude: 0.001 }).length, 4)
})

test('Home and Work go by their label, every other address by its place', () => {
  const place = toPlace('Jhabua Tower, Indore', point)
  assert.equal(titleOf(place), 'Jhabua Tower')
  assert.equal(titleOf({ ...place, label: 'Home' }), 'Home')
  assert.equal(titleOf({ ...place, label: 'Other' }), 'Jhabua Tower')
})

test('a map tile is read without TextDecoder', () => {
  const name = 'Café Coffee Day, Indore'
  const pbf = new Pbf()
  pbf.writeMessage(3, (_, layer) => {
    layer.writeVarintField(15, 2)
    layer.writeStringField(1, 'poi')
    layer.writeMessage(2, (_, spot) => {
      spot.writePackedVarint(2, [0, 0])
      spot.writeVarintField(3, 1) // a point
      spot.writePackedVarint(4, [9, 4096, 4096]) // in the middle of the tile
    })
    layer.writeStringField(3, 'name')
    layer.writeMessage(4, (_, value) => value.writeStringField(1, name))
    layer.writeVarintField(5, 4096)
  })
  const data = pbf.finish()
  const [spot, ...rest] = readTile(data.slice().buffer, 11644, 7125)
  assert.equal(rest.length, 0)
  assert.equal(spot.name, name)
  assert.deepEqual(tilesAround(spot), [{ x: 11644, y: 7125 }])
})
