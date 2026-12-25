import assert from 'node:assert/strict'
import test from 'node:test'
import { isUsable, readSession, sessionUrl, tileUrl, viewportUrl } from './tiles.ts'

const google = { expiresAt: 2_000_000_000_000, key: 'a key', session: 'ses+1' }

test('the pictures are Google ones only with a session', () => {
  assert.equal(tileUrl(undefined, '12/2933/1774'), 'https://tile.openstreetmap.org/12/2933/1774.png')
  assert.equal(tileUrl(google, '12/2933/1774'), 'https://tile.googleapis.com/v1/2dtiles/12/2933/1774?session=ses%2B1&key=a%20key')
  assert.equal(sessionUrl('a&b'), 'https://tile.googleapis.com/v1/createSession?key=a%26b')
})

test('a session is read from the answer and kept until it nearly ends', () => {
  assert.deepEqual(readSession('k', { expiry: '2000000000', session: 's', tileWidth: 256 }), { expiresAt: 2_000_000_000_000, key: 'k', session: 's' })
  for (const answer of [null, {}, { error: { code: 403 } }, { session: 's' }, { expiry: '2000000000', session: '' }]) {
    assert.equal(readSession('k', answer), undefined)
  }
  assert.equal(isUsable(google, 'a key', google.expiresAt - 7_200_000), true)
  assert.equal(isUsable(google, 'a key', google.expiresAt - 60_000), false)
  assert.equal(isUsable(google, 'another key', 0), false)
  assert.equal(isUsable(undefined, 'a key', 0), false)
})

test('the area of the credit is rounded outwards', () => {
  const url = new URL(viewportUrl(google, { east: 75.873, north: 22.731, south: 22.709, west: 75.841, zoom: 13.6 }))
  assert.equal(url.pathname, '/tile/v1/viewport')
  assert.deepEqual(
    ['zoom', 'north', 'south', 'east', 'west'].map((name) => url.searchParams.get(name)),
    ['14', '22.8', '22.7', '75.9', '75.8']
  )
})
