import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createQueue, keepFor, mapLink, newId, routeOf } from './livestockFarm.ts'

/** A phone and a server that can lose the network. The server keeps each id once, as the real one does. */
function world() {
  const now = { phone: [], server: new Map(), isOnline: false, refuses: new Set(), answerIsLost: false, posts: 0 }
  const queue = createQueue({
    post: async (item) => {
      now.posts++
      await Promise.resolve()
      if (!now.isOnline) throw new Error('no network')
      if (now.refuses.has(item.id)) throw new Error('refused')
      if (!now.server.has(item.id)) now.server.set(item.id, item)
      if (now.answerIsLost) throw new Error('no network')
    },
    read: async () => structuredClone(now.phone),
    refusalOf: (error) => (error.message === 'refused' ? 'Not allowed' : ''),
    write: async (items) => void (now.phone = structuredClone(items)),
  })
  return { now, queue }
}
const item = (id, step = 'notes') => ({ at: '/visit', body: { id }, id, step })

test('a note without network stays on the phone and is sent later', async () => {
  const { now, queue } = world()
  await queue.add(item('a', 'arrive'))
  await queue.add(item('b'))
  await queue.send()
  assert.equal(now.posts, 1) // the note never comes before the arrival
  assert.deepEqual(now.phone.map(({ id }) => id), ['a', 'b'])
  now.isOnline = true
  await queue.send()
  assert.deepEqual([...now.server.keys()], ['a', 'b'])
  assert.deepEqual([now.phone, queue.items()], [[], []])
})

test('a lost answer does not make a second note', async () => {
  const { now, queue } = world()
  Object.assign(now, { answerIsLost: true, isOnline: true })
  await queue.add(item('a'))
  await queue.send()
  assert.equal(now.phone.length, 1)
  now.answerIsLost = false
  await Promise.all([queue.send(), queue.send()])
  assert.equal(now.server.size, 1)
  assert.equal(now.posts, 2)
  assert.equal(now.phone.length, 0)
})

test('a refused note is kept with the reason, and the next ones go on', async () => {
  const { now, queue } = world()
  now.isOnline = true
  now.refuses.add('a')
  await Promise.all([queue.add(item('a')), queue.add(item('b'))])
  await queue.send()
  assert.deepEqual(now.phone.map(({ id, error }) => [id, error]), [['a', 'Not allowed']])
  await queue.send()
  assert.equal(now.posts, 2) // not again by itself
  now.refuses.clear()
  await queue.retry()
  await queue.send()
  assert.deepEqual([...now.server.keys()], ['b', 'a'])
})

test('a note that is written while others are sent is not lost', async () => {
  const { now, queue } = world()
  now.isOnline = true
  await queue.add(item('a'))
  const sending = queue.send()
  await queue.add(item('b'))
  await sending
  await queue.send()
  assert.equal(now.server.size, 2)
})

test('a logout empties the queue, and a full phone is an error', async () => {
  const { now, queue } = world()
  await queue.add(item('a'))
  now.phone = []
  now.isOnline = true
  await queue.send()
  assert.equal(now.server.size, 0)
  const full = createQueue({ post: async () => {}, read: async () => [], refusalOf: () => '', write: async () => { throw new Error('full') } })
  await assert.rejects(full.add(item('a')))
})

test('an id is a uuid of version 4', () => assert.match(newId(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/))

test('the route goes on to the nearest farm that is left', () => {
  const at = (latitude, longitude = 75) => ({ latitude, longitude })
  const stops = [{ id: 'far', place: at(23) }, { id: 'near', place: at(22.1) }, { id: 'middle', place: at(22.5) }]
  assert.deepEqual(routeOf(at(22), stops).map(({ id }) => id), ['near', 'middle', 'far'])
  assert.deepEqual(routeOf(at(22), []), [])
  assert.equal(mapLink(at(22), [at(22.1), at(23)]), 'https://www.google.com/maps/dir/?api=1&origin=22,75&destination=23,75&waypoints=22.1%2C75')
})

/** A phone that is emptied at the end of a login. */
function phoneOf(phone) {
  const now = { saved: null, user: phone }
  const kept = keepFor({ get: async () => now.saved, person: async () => now.user, set: async (saved) => void (now.saved = saved) })
  return { kept, logout: () => Object.assign(now, { saved: null, user: undefined }), now }
}

test('what waits is there again when the same person logs in after an ended login', async () => {
  const { kept, logout, now } = phoneOf('9000000001')
  let isLoggedIn = true
  const sent = []
  const queue = createQueue({
    ...kept,
    post: async ({ id }) => {
      if (!isLoggedIn) throw new Error('login ended')
      sent.push(id)
    },
    refusalOf: () => '',
  })
  isLoggedIn = false
  await queue.add(item('a'))
  await queue.send()
  logout()
  await queue.load()
  assert.deepEqual(queue.items(), [])
  await assert.rejects(queue.add(item('b')))
  now.user = '9000000001'
  await queue.load()
  assert.deepEqual(queue.items().map(({ id }) => id), ['a'])
  assert.match(now.saved, /"id":"a"/) // on the phone again, not only in the memory
  isLoggedIn = true
  await queue.send()
  assert.deepEqual([sent, queue.items()], [['a'], []])
  logout()
  now.user = '9000000001'
  await queue.load()
  assert.deepEqual(queue.items(), [])
})

test('another person never gets what waits', async () => {
  const { kept, logout, now } = phoneOf('9000000001')
  await kept.write([{ ...item('a'), error: '' }])
  const left = now.saved
  logout()
  Object.assign(now, { saved: left, user: '9000000002' }) // even when it was still on the phone
  assert.deepEqual(await kept.read(), [])
  now.user = '9000000001'
  now.saved = null
  assert.deepEqual(await kept.read(), [])
})
