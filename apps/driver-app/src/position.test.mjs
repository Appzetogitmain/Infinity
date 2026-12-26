import assert from 'node:assert/strict'
import test from 'node:test'
import { findPosition } from './position.ts'

const GPS = { latitude: 22.71, longitude: 75.85 }
const NETWORK = { latitude: 22.72, longitude: 75.86 }
const OFF = 2
const TIMEOUT = 3

/** A phone whose GPS and network each answer with a point or an error code after some milliseconds. */
const phone = (gps, network) => (found, failed, options) => {
  const [answer, after] = options.enableHighAccuracy ? gps : network
  setTimeout(() => (typeof answer === 'number' ? failed({ code: answer }) : found({ coords: answer })), after)
}
const find = (gps, network) => findPosition(phone(gps, network), 40)

test('GPS is used when it answers soon', async () => {
  assert.deepEqual(await find([GPS, 1], [NETWORK, 200]), { point: GPS })
  assert.deepEqual(await find([GPS, 15], [NETWORK, 1]), { point: GPS })
})

test('indoors, where GPS finds nothing, the network answers', async () => {
  assert.deepEqual(await find([GPS, 300], [NETWORK, 1]), { point: NETWORK })
  assert.deepEqual(await find([TIMEOUT, 1], [NETWORK, 20]), { point: NETWORK })
  assert.deepEqual(await find([TIMEOUT, 20], [NETWORK, 1]), { point: NETWORK })
})

test('GPS alone is enough', async () => {
  assert.deepEqual(await find([GPS, 80], [TIMEOUT, 1]), { point: GPS })
})

test('it tells location that is off from a search that found nothing', async () => {
  assert.deepEqual(await find([OFF, 1], [OFF, 1]), { problem: 'off' })
  assert.deepEqual(await find([TIMEOUT, 20], [TIMEOUT, 20]), { problem: 'not found' })
})
