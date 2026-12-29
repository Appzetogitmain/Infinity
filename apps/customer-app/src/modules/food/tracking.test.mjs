import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as t from './tracking.ts'

const at = (latitude, longitude) => ({ latitude, longitude })
/** North for about 1.1 km, then east. */
const road = [at(22.7, 75.8), at(22.71, 75.8), at(22.71, 75.81)]
const close = (a, b, by = 1e-4) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`)

test("Google's encoding becomes a road", () => {
  assert.deepEqual(t.decodeRoad('_p~iF~ps|U_ulLnnqC_mqNvxq`@'), [at(38.5, -120.2), at(40.7, -120.95), at(43.252, -126.453)])
  assert.deepEqual(t.decodeRoad(''), [])
})

test('the bike follows the road around the corner', () => {
  const start = t.planMove(null, { goal: road[2], rider: road[0], road })(1)
  assert.equal(start.heading, 0)
  assert.equal(start.ahead.length, 3)
  const move = t.planMove(start, { goal: road[2], rider: at(22.7101, 75.806), road })
  const corner = move(0.4)
  close(corner.at.longitude, 75.8) // still on the first street, not across the houses
  const end = move(1)
  close(end.at.latitude, 22.71)
  close(end.at.longitude, 75.806)
  assert.equal(Math.round(end.heading), 90)
  assert.equal(end.ahead.length, 2)
})

test('a small jump back is not a turn', () => {
  const now = t.rideAlong(road, 500)
  const back = t.rideAlong(road, 470).at
  assert.deepEqual(t.planMove(now, { goal: road[2], rider: back, road })(1).at, now.at)
})

test('without a road the bike goes straight, and stands still at a door', () => {
  const now = { ahead: [], at: road[0], heading: 45 }
  const move = t.planMove(now, { goal: road[2], rider: road[1], road: [] })
  close(move(0.5).at.latitude, 22.705)
  assert.deepEqual(move(1).ahead, [road[1], road[2]])
  assert.deepEqual(t.planMove(now, { goal: null, rider: road[0], road: [] })(1), { ahead: [], at: road[0], heading: 45 })
})

test('it turns over the shorter side', () => {
  assert.equal(t.turn(350, 10, 0.5), 0)
  assert.equal(t.turn(10, 350, 0.5), 0)
  assert.equal(t.turn(90, 180, 1), 180)
})

/** Where a point is drawn, in pixels from the top left. */
function drawn(point, { center, zoom }, { width, height }) {
  const world = ({ latitude, longitude }) => [((longitude + 180) / 360) * 256 * 2 ** zoom, (0.5 - Math.atanh(Math.sin((latitude * Math.PI) / 180)) / (2 * Math.PI)) * 256 * 2 ** zoom]
  const [[x, y], [cx, cy]] = [world(point), world(center)]
  return [x - cx + width / 2, y - cy + height / 2]
}

test('all places are in the free part of the map, stretched and at rest', () => {
  const size = { height: 700, width: 390 }
  for (const room of [{ bottom: 250, side: 44, top: 140 }, { bottom: 400, side: 44, top: 200 }]) {
    const camera = t.cameraFor(road, size, room)
    for (const point of road) {
      const [x, y] = drawn(point, camera, size)
      assert.ok(x >= 43 && x <= 347, `x ${x}`)
      assert.ok(y >= room.top - 1 && y <= 700 - room.bottom + 1, `y ${y}`)
    }
  }
  assert.equal(t.cameraFor([road[0]], size, { bottom: 0, side: 0, top: 0 }).zoom, 16.5)
})

test('the map leaves room on every screen', () => {
  for (const screen of [568, 640, 800, 915]) {
    const { open, resting, travel } = t.heightsOf(screen, 24, 200)
    assert.ok(open < screen && resting < open && travel >= 90)
    assert.ok(resting - 24 - t.BAR - 200 - t.CARD_GAP >= 90, `little map at ${screen}`)
  }
})

test('a pull settles in the state it was pulled to', () => {
  assert.equal(t.settleAt(250, 300, false), 300) // pulled a little: back
  assert.equal(t.settleAt(200, 300, false), 0)
  assert.equal(t.settleAt(20, 300, true), 0)
  assert.equal(t.settleAt(100, 300, true), 300)
  assert.equal(t.settleAt(500, 300, false), 500) // reading the page
})

test('the card has words for every state', () => {
  assert.deepEqual(t.tell('ready_for_pickup', 'Kitchen', undefined), ['Food is packed', 'Looking for a delivery partner'])
  assert.deepEqual(t.tell('picked_up', 'Kitchen', 'Ravi Kumar'), ['On the way', 'Ravi is bringing your food'])
  assert.match(t.tell('reached_drop', 'Kitchen', ' ')[1], /^Your delivery partner/)
  assert.match(t.tell('created', 'Kitchen', undefined)[1], /Kitchen/)
})

test('payment and age are said as they are', () => {
  assert.equal(t.tellPayment({ paymentMethod: 'cash', paymentStatus: 'due' }, '₹102')[0], 'Pay ₹102 in cash')
  assert.equal(t.tellPayment({ paymentMethod: 'wallet', paymentStatus: 'paid' }, '₹102')[0], '₹102 paid from your wallet')
  assert.equal(t.tellPayment({ paymentMethod: 'cash', paymentStatus: 'not_needed' }, '₹102')[0], 'Nothing to pay')
  assert.equal(t.tellPayment({ isTakeaway: true, paymentMethod: 'cash', paymentStatus: 'due' }, '₹102')[1], 'At the restaurant, when you collect it')
  assert.equal(t.tellPayment({ isTakeaway: true, paymentMethod: 'wallet', paymentStatus: 'paid' }, '₹102')[1], 'Nothing to pay at the restaurant')
  assert.equal(t.lastSeen(new Date(0).toISOString(), 60_000), '')
  assert.equal(t.lastSeen(new Date(0).toISOString(), 250_000), 'Seen 4 min ago')
})

test('a takeaway never speaks of a delivery partner', () => {
  assert.deepEqual(t.tellTakeaway('ready_for_pickup', 'Kitchen'), ['Ready to collect', 'Your food waits for you at Kitchen'])
  for (const status of ['created', 'confirmed', 'preparing', 'ready_for_pickup']) {
    assert.doesNotMatch(t.tellTakeaway(status, 'Kitchen').join(' '), /deliver|partner|riding/i)
  }
})
