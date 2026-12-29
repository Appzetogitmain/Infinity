import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addSums,
  askedAgo,
  bagLabels,
  canRelease,
  cancelReason,
  cashDue,
  cashTaken,
  describe,
  directions,
  endedAt,
  fromBeauty,
  fromFood,
  fromGrocery,
  fromLaundry,
  goesToCustomer,
  isOver,
  itemCount,
  laundryDone,
  laundryParts,
  laundryStep,
  metersBetween,
  nextStep,
  openOffers,
  partsDone,
  phoneLink,
  ringKey,
  toHandIn,
  unavailable,
} from './model.ts'

const at = (time) => `2026-12-25T${time}:00.000Z`
const order = (data) => ({
  address: {
    city: 'Indore',
    label: '',
    landmark: 'Near the park',
    line: '12 MG Road',
    location: { latitude: 22.72, longitude: 75.86 },
    pincode: '452001',
  },
  askedAt: null,
  bill: { tipPaise: 1_000, totalPaise: 45_000 },
  createdAt: at('10:00'),
  customer: { name: 'Asha', phone: null },
  distanceKm: 2.4,
  events: [],
  id: 'a1',
  note: '',
  number: 'F-1',
  paymentMethod: 'cash',
  paymentStatus: 'due',
  riderPayPaise: 5_000,
  status: 'confirmed',
  ...data,
})
const food = (data) =>
  fromFood(
    order({
      lines: [
        {
          addons: [{ name: 'Cheese', quantity: 2 }],
          name: 'Pizza',
          quantity: 2,
          variantName: 'Large',
        },
      ],
      restaurant: {
        address: 'Vijay Nagar',
        location: { latitude: 22.75, longitude: 75.89 },
        name: 'Cafe',
        phone: '9000000002',
      },
      ...data,
    })
  )
const grocery = (data) =>
  fromGrocery(
    order({
      lines: [{ name: 'Rice', packLabel: '5 kg', quantity: 1 }],
      store: { address: 'Palasia', name: 'Mart', phone: '9000000003' },
      storeLocation: null,
      ...data,
    })
  )

test('both businesses become one kind of delivery', () => {
  const meal = food()
  assert.equal(meal.key, 'food:a1')
  assert.equal(meal.askedAt, at('10:00'))
  assert.equal(meal.dropAddress, '12 MG Road, Near the park, Indore, 452001')
  assert.deepEqual(meal.items, [{ detail: 'Large, Cheese x2', name: 'Pizza', quantity: 2 }])
  assert.equal(itemCount(meal), 2)
  assert.equal(meal.tipPaise, 1_000)
  const shopping = grocery({ riderPayPaise: null })
  assert.equal(shopping.store.name, 'Mart')
  assert.equal(grocery({ customer: { name: 'Meera', phone: '' } }).customer.phone, null)
  assert.equal(shopping.store.location, null)
  assert.equal(shopping.payPaise, 0)
  assert.deepEqual(shopping.items, [{ detail: '5 kg', name: 'Rice', quantity: 1 }])
})

test('the steps of a delivery follow each other', () => {
  const states = [
    'confirmed',
    'preparing',
    'ready_for_pickup',
    'reached_pickup',
    'picked_up',
    'reached_drop',
    'delivered',
    'cancelled_by_admin',
  ]
  const steps = states.map((status) => nextStep(food({ status })))
  assert.deepEqual(
    steps.map((step) => step?.to),
    [
      'reached_pickup',
      'reached_pickup',
      'reached_pickup',
      'picked_up',
      'reached_drop',
      'delivered',
      undefined,
      undefined,
    ]
  )
  assert.deepEqual(
    steps.filter((step) => step?.needsCode).map((step) => step.to),
    ['delivered']
  )
  assert.deepEqual(
    states.map((status) => partsDone({ status })),
    [1, 1, 1, 2, 3, 4, 4, 0]
  )
  assert.equal(steps[0].label, 'I have reached the restaurant')
  assert.equal(nextStep(grocery()).label, 'I have reached the store')
})

test('an order can be given back only before pickup', () => {
  for (const status of ['confirmed', 'preparing', 'ready_for_pickup', 'reached_pickup'])
    assert.ok(canRelease({ status }), status)
  for (const status of ['picked_up', 'reached_drop', 'delivered', 'cancelled_by_admin'])
    assert.ok(!canRelease({ status }), status)
})

test('a cancelled order shows why', () => {
  const gone = food({
    events: [{ at: at('10:30'), reason: 'Kitchen closed', status: 'cancelled_by_restaurant' }],
    status: 'cancelled_by_restaurant',
  })
  assert.ok(isOver(gone))
  assert.equal(cancelReason(gone), 'Kitchen closed')
  assert.deepEqual(describe(gone), { body: 'Kitchen closed', title: 'Order cancelled' })
  assert.equal(endedAt(gone), at('10:30'))
  assert.equal(endedAt(food()), at('10:00'))
})

test('cash to collect, cash taken and what is handed in', () => {
  assert.equal(cashDue(food()), 45_000)
  assert.equal(cashDue(food({ paymentStatus: 'paid' })), 0)
  assert.equal(cashTaken(food()), 0)
  assert.equal(cashTaken(food({ paymentStatus: 'paid', status: 'delivered' })), 45_000)
  assert.equal(cashTaken(food({ paymentMethod: 'online', status: 'delivered' })), 0)
  assert.equal(toHandIn(45_000, 5_000), 40_000)
  assert.equal(toHandIn(0, 5_000), -5_000)
  assert.deepEqual(addSums({ count: 1, paise: 100 }, { count: 2, paise: 50 }), {
    count: 3,
    paise: 150,
  })
})

test('requests of both businesses: oldest first, and a skipped one returns when it is sent again', () => {
  const meal = food({ askedAt: at('10:05') })
  const shopping = grocery({ askedAt: at('10:02') })
  assert.deepEqual(
    openOffers([meal, shopping], new Set()).map((o) => o.business),
    ['grocery', 'food']
  )
  const skipped = new Set([ringKey(meal)])
  assert.deepEqual(
    openOffers([meal, shopping], skipped).map((o) => o.business),
    ['grocery']
  )
  assert.equal(openOffers([food({ askedAt: at('10:06') })], skipped).length, 1)
})

test('distances, ways and calls', () => {
  const meters = metersBetween(
    { latitude: 22.72, longitude: 75.86 },
    { latitude: 22.73, longitude: 75.86 }
  )
  assert.ok(meters > 1100 && meters < 1125, String(meters))
  assert.equal(
    directions({ latitude: 1, longitude: 2 }, 'x'),
    'https://www.google.com/maps/dir/?api=1&destination=1,2&travelmode=driving'
  )
  assert.match(directions(null, '12 MG Road, Indore'), /destination=12%20MG%20Road%2C%20Indore&/)
  assert.equal(phoneLink('9000000002'), 'tel:+919000000002')
  assert.equal(phoneLink('+917314000000'), 'tel:+917314000000')
})

test('a business that does not answer is named, and only that one', () => {
  assert.equal(unavailable([]), '')
  assert.equal(unavailable(['grocery']), 'Grocery deliveries are not available right now.')
  assert.equal(
    unavailable(['food', 'grocery']),
    'Food and Grocery deliveries are not available right now.'
  )
})

test('how long a request has waited counts up, and never below zero', () => {
  const at = '2026-12-25T10:00:00.000Z'
  const after = (seconds) => askedAgo(at, Date.parse(at) + seconds * 1000)
  assert.equal(after(-5), '0s ago')
  assert.equal(after(29), '29s ago')
  assert.equal(after(150), '2 min ago')
  assert.equal(after(7300), '2 h ago')
})

test('a beauty order is taken from the salon, with cash only when it is not paid', () => {
  const beauty = (data) =>
    fromBeauty({
      address: { city: 'Indore', label: '', landmark: '', line: '2 Test Road', location: { latitude: 22.7, longitude: 75.8 }, pincode: '452001' },
      askedAt: at('10:05'),
      cashPaise: 34_000,
      createdAt: at('10:00'),
      customer: { name: 'Asha', phone: null },
      distanceKm: 2.1,
      events: [],
      id: 'b1',
      lines: [{ name: 'Shampoo', quantity: 2 }],
      number: 'S-1',
      riderPayPaise: 3_000,
      status: 'ready_for_pickup',
      store: { address: '1 Test Road', location: { latitude: 22.7, longitude: 75.8 }, name: 'Salon', phone: '9000000002' },
      totalPaise: 34_000,
      ...data,
    })
  assert.equal(nextStep(beauty()).label, 'I have reached the salon')
  assert.equal(beauty().dropAddress, '2 Test Road, Indore, 452001')
  assert.equal(cashDue(beauty()), 34_000)
  assert.equal(cashDue(beauty({ cashPaise: 0 })), 0)
  assert.equal(cashTaken(beauty({ status: 'delivered' })), 34_000)
  assert.equal(cashDue(beauty({ status: 'delivered' })), 0)
  assert.equal(cashTaken(beauty({ cashPaise: 0, status: 'delivered' })), 0)
  assert.equal(isOver(beauty({ status: 'cancelled' })), true)
})

const laundry = (data) =>
  fromLaundry({
    address: { city: 'Indore', label: '', landmark: '', line: '2 Test Road', location: { latitude: 22.7, longitude: 75.8 }, pincode: '452001' },
    askedAt: at('10:05'),
    attempt: 1,
    bagCodes: [],
    bags: 2,
    cashPaise: 0,
    createdAt: at('10:00'),
    customer: { name: 'Asha', phone: '9000000001' },
    distanceKm: 2.1,
    doneAt: null,
    failReason: '',
    id: 't1',
    isUnprocessed: false,
    leg: 'pickup',
    note: '',
    number: 'LND-1',
    orderId: 'o1',
    payPaise: 2_500,
    rack: '',
    shop: { address: '1 Shop Road', location: { latitude: 22.75, longitude: 75.89 }, name: 'FreshWash', phone: '9000000002' },
    status: 'assigned',
    windowAt: at('11:00'),
    ...data,
  })

test('laundry is collected at the customer and brought back from the shop', () => {
  const pickup = laundry()
  assert.equal(pickup.store.name, 'Asha')
  assert.equal(pickup.customer.name, 'FreshWash')
  assert.equal(pickup.dropAddress, '1 Shop Road')
  const back = laundry({ cashPaise: 77_560, leg: 'return', status: 'carrying' })
  assert.equal(back.store.name, 'FreshWash')
  assert.equal(back.dropAddress, '2 Test Road, Indore, 452001')
  assert.equal(cashDue(back), 77_560)
  assert.equal(cashTaken(laundry({ cashPaise: 77_560, leg: 'return', status: 'done' })), 77_560)
  assert.equal(cashDue(pickup), 0)
  // Before the journey is ours, nobody is named.
  assert.equal(laundry({ customer: { name: '', phone: null } }).store.name, 'Customer')
})

test('the shop scans the bags, so the captain waits there', () => {
  const steps = (leg, more = {}) => ['assigned', 'arrived', 'carrying', 'done', 'failed'].map((status) => laundryStep({ failReason: '', leg, status, ...more }))
  assert.deepEqual(steps('pickup'), ['arrive', 'collect', 'wait', null, null])
  assert.deepEqual(steps('return'), ['arrive', 'wait', 'hand-over', null, null])
  // Nobody was there: the bags go back, and the way leads to the shop again.
  const failed = { failReason: 'customer absent', leg: 'return', status: 'carrying' }
  assert.equal(laundryStep(failed), 'wait')
  assert.equal(goesToCustomer(failed), false)
  assert.equal(goesToCustomer({ ...failed, failReason: '' }), true)
  assert.equal(goesToCustomer({ failReason: '', leg: 'pickup', status: 'assigned' }), true)
  assert.match(describe(laundry({ ...failed })).title, /back to the shop/)
  assert.equal(laundryDone({ status: 'done' }), laundryParts.pickup.length)
})

test('a laundry journey can be given back only before the bags are taken', () => {
  assert.ok(canRelease(laundry()))
  assert.ok(canRelease(laundry({ status: 'arrived' })))
  assert.ok(!canRelease(laundry({ status: 'carrying' })))
  assert.ok(isOver(laundry({ status: 'done' })))
  assert.ok(isOver(laundry({ status: 'failed' })))
})

test('bags get labels, or keep the numbers they have', () => {
  assert.deepEqual(bagLabels(2), ['B01', 'B02'])
  assert.deepEqual(bagLabels(2, ' bag17, BAG18 bag17'), ['BAG17', 'BAG18'])
})
