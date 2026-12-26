import assert from 'node:assert/strict'
import test from 'node:test'
import { createPresence } from './presence.ts'

const wait = (ms) => new Promise((done) => setTimeout(done, ms))
const none = async () => undefined

/** A server that remembers the last thing it was told, after `delay` milliseconds on the way. */
function server({ locateMs = 0, onlineMs = 0 } = {}) {
  const told = []
  const presence = createPresence(
    () => wait(locateMs).then(() => 'here'),
    async (isOnline) => {
      await wait(isOnline ? onlineMs : 0)
      told.push(isOnline)
      return isOnline
    }
  )
  return { presence, told }
}

test('a position that is on its way does not switch the driver on again', async () => {
  const { presence, told } = server({ onlineMs: 30 })
  const sent = presence.share()
  await wait(5)
  assert.equal(await presence.stop(none), false)
  assert.equal(await sent, undefined)
  assert.deepEqual(told, [true, false])
})

test('a phone that still looks for its place sends nothing after the driver went offline', async () => {
  const { presence, told } = server({ locateMs: 30 })
  const sent = presence.share()
  await presence.stop(none)
  assert.equal(await sent, undefined)
  assert.equal(await presence.share(), undefined)
  assert.deepEqual(told, [false])
})

test('offline waits for the background service', async () => {
  const { presence, told } = server()
  await presence.stop(() => wait(20).then(() => told.push('service stopped')))
  assert.deepEqual(told, ['service stopped', false])
})

test('the driver can go online again, and stays online when offline did not reach the server', async () => {
  const { presence } = server()
  await presence.stop(none)
  presence.start()
  assert.equal(await presence.share(), true)

  const broken = createPresence(async () => 'here', async (isOnline) => {
    if (!isOnline) throw new Error('No internet')
    return isOnline
  })
  await assert.rejects(broken.stop(none), /No internet/)
  assert.equal(await broken.share(), true)
})
