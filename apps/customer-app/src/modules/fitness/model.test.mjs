import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as m from './model.ts'

test('days and times are those of India', () => {
  assert.equal(m.today(new Date('2026-12-31T18:30:00Z')), '2027-01-01')
  assert.deepEqual(m.daysFrom('2026-12-31', 2), ['2026-12-31', '2027-01-01'])
  assert.equal(m.showDay('2026-12-24', '2026-12-24'), 'Today')
  assert.equal(m.showDay('2026-12-25', '2026-12-24'), 'Fri 25 Dec')
  assert.equal(m.fullDay('2027-02-04'), '4 Feb 2027')
  assert.equal(m.showTime('2026-12-24T06:30:00Z'), '12:00 pm')
})

test('a membership pays for the customer and not for guests', () => {
  assert.equal(m.totalOf(20000, 0, false), 20000)
  assert.equal(m.totalOf(20000, 0, true), 0)
  assert.equal(m.totalOf(20000, 2, true), 40000)
  assert.equal(m.guestProblem(['Ravi', ' ']), 'Enter the name of each guest.')
  assert.equal(m.guestProblem([]), '')
})

test('only a membership that is valid on the day of the class pays for it', () => {
  const session = { venue: { id: 'gym' }, startsAt: '2027-01-10T04:00:00Z' }
  const member = { venue: { id: 'gym' }, status: 'active', plan: { includesClasses: true }, startDay: '2027-01-01', endDay: '2027-01-31', freeze: null }
  assert.equal(m.coveringMembership([member], session), member)
  for (const wrong of [
    { venue: { id: 'other' } }, { status: 'expired' }, { plan: { includesClasses: false } }, { startDay: '2027-01-11' }, { endDay: '2027-01-09' },
    { freeze: { from: '2027-01-10', to: '2027-01-10' } },
  ]) assert.equal(m.coveringMembership([{ ...member, ...wrong }], session), undefined, JSON.stringify(wrong))
})

test('bookings that are still to come go first', () => {
  const one = (id, status, startsAt) => ({ id, status, startsAt })
  const { upcoming, past } = m.splitBookings([
    one('a', 'completed', '2027-01-01'), one('b', 'confirmed', '2027-01-09'), one('c', 'waitlisted', '2027-01-08'), one('d', 'cancelled', '2027-01-05'),
  ])
  assert.deepEqual(upcoming.map(({ id }) => id), ['c', 'b'])
  assert.deepEqual(past.map(({ id }) => id), ['d', 'a'])
})

test('the time to pay counts down to nothing', () => {
  const now = Date.parse('2027-01-01T00:00:00Z')
  assert.equal(m.timeLeft('2027-01-01T00:09:05Z', now), '9:05')
  assert.equal(m.timeLeft('2027-01-01T00:00:00Z', now), '')
})

test('a renewal starts the day after, or today when it ended before', () => {
  const at = (status, endDay) => m.renewalDay({ endDay, status }, 30, '2027-01-10')
  assert.equal(at('active', '2027-01-20'), '2027-01-21')
  assert.equal(at('active', '2027-02-08'), '2027-02-09')
  assert.equal(at('active', '2027-02-09'), undefined)
  assert.equal(at('expired', '2026-12-01'), '2027-01-10')
  assert.equal(at('cancelled', '2027-01-20'), undefined)
})

test('the big card says what to do next', () => {
  const at = (status, more = {}) => m.nextStep({ isOffered: false, kind: 'class', session: null, status, ...more }).button
  assert.equal(at('confirmed'), 'Check in')
  assert.equal(at('confirmed', { session: { isOnline: true } }), 'Join')
  assert.equal(at('awaiting_payment'), 'Pay now')
  assert.equal(at('waitlisted'), 'View')
  assert.equal(at('waitlisted', { isOffered: true }), 'Take it')
  assert.equal(m.nextStep({ isOffered: false, kind: 'day_pass', session: null, status: 'confirmed' }).title, 'NEXT VISIT')
  assert.equal(m.activityOf({ session: null }), 'gym')
  assert.deepEqual(['training', 'court', 'yoga'].map((category) => m.activityOf({ session: { category } })), ['trainer', 'court', 'yoga'])
  assert.equal(m.agesOf({ maxAge: 12, minAge: 6 }), 'Ages 6 to 12')
  assert.equal(m.agesOf({ maxAge: null, minAge: null }), '')
})

test('venues are sorted, and those without a value go last', () => {
  const list = [{ id: 'a', distanceKm: 5, fromPaise: null, rating: 0 }, { id: 'b', distanceKm: null, fromPaise: 900, rating: 4.5 }, { id: 'c', distanceKm: 1, fromPaise: 1200, rating: 4.9 }]
  const ids = (sort) => m.sortVenues(list, sort).map(({ id }) => id).join('')
  assert.deepEqual([ids('near'), ids('rating'), ids('price')], ['cab', 'cba', 'bca'])
})

test('the map shows all places', () => {
  const view = m.viewOf([{ latitude: 22.6, longitude: 75.8 }, { latitude: 22.8, longitude: 75.9 }])
  assert.ok(Math.abs(view.latitude - 22.7) < 1e-9 && view.zoom > 9 && view.zoom < 12)
  assert.equal(m.viewOf([{ latitude: 22.6, longitude: 75.8 }]).zoom, 14)
})

test('the calendar has whole weeks around today', () => {
  const weeks = m.calendarWeeks('2026-12-26')
  assert.deepEqual([weeks.length, weeks[0][0], weeks[0][6], weeks[4][6]], [5, '2026-12-20', '2026-12-26', '2027-01-23'])
  assert.equal(m.monthOf('2027-01-02'), 'January 2027')
  assert.deepEqual(m.dayParts('2027-01-01'), ['Fri', '1'])
})

test('classes are searched, filtered and sorted', () => {
  const one = (id, more) => ({ id, name: 'Yoga', trainerName: 'Meera', venue: { name: 'Prana' }, level: 'all', startsAt: '2027-01-01T04:00:00Z', pricePaise: 20000, placesLeft: 3, waiting: 0, distanceKm: 2, ...more })
  const list = [
    one('a', { level: 'advanced', startsAt: '2027-01-01T09:00:00Z', pricePaise: 0 }), one('b', { trainerName: 'Rohan', placesLeft: 0, distanceKm: 1 }),
    one('c', { startsAt: '2027-01-01T05:00:00Z', waiting: 1, distanceKm: null }),
  ]
  const ids = (more) => m.pickClasses(list, { level: '', onlyFree: false, onlyOpen: false, search: '', sort: 'time', ...more }).map(({ id }) => id).join('')
  assert.equal(ids({}), 'bca')
  assert.equal(ids({ sort: 'near' }), 'bac')
  assert.equal(ids({ sort: 'price' }), 'abc')
  assert.equal(ids({ search: ' rohan' }), 'b')
  assert.equal(ids({ level: 'beginner' }), 'bc')
  assert.equal(ids({ onlyFree: true }), 'a')
  assert.equal(ids({ onlyOpen: true }), 'a')
})

test('a cancelled booking no longer counts as booked', () => {
  const at = (status) => ({ session: { id: 's' }, status })
  assert.equal(m.bookingOf([at('cancelled'), at('expired'), { session: null, status: 'confirmed' }], 's'), undefined)
  assert.equal(m.bookingOf([at('cancelled'), at('waitlisted')], 's').status, 'waitlisted')
})

test('weights are typed in kilograms and kept in grams', () => {
  assert.deepEqual(['64.5', '64,5', ' 70 ', '', 'abc', '1234', '64.55'].map(m.gramsOf), [64_500, 64_500, 70_000, null, undefined, undefined, undefined])
})

test('places are open by the clock in India, also after midnight, and never on a closed day', () => {
  const at = (time) => new Date(`2027-01-05T${time}:00+05:30`)
  const day = { closeTime: '22:00', closures: [], openTime: '06:00' }
  const night = { ...day, closeTime: '02:00', openTime: '18:00' }
  assert.deepEqual(['05:59', '06:00', '22:00'].map((time) => m.isOpenAt(day, at(time))), [false, true, false])
  assert.deepEqual(['01:00', '12:00', '23:00'].map((time) => m.isOpenAt(night, at(time))), [true, false, true])
  assert.equal(m.isOpenAt({ closeTime: '', closures: [], openTime: '' }, at('03:00')), true)
  assert.equal(m.isOpenAt({ ...day, closures: [{ from: '2027-01-05', to: '2027-01-06' }] }, at('10:00')), false)
})

test('places are filtered by service, facilities, price and rating together', () => {
  const venue = (id, more) => ({ closeTime: '', closures: [], facilities: ['Parking'], fromPaise: 99_900, id, openTime: '', rating: 4.5, services: ['yoga'], ...more })
  const all = [venue('a'), venue('b', { facilities: [] }), venue('c', { fromPaise: null }), venue('d', { rating: 0 }), venue('e', { services: ['zumba'] })]
  const ids = (filter) => m.pickVenues(all, { ...m.noVenueFilter, ...filter }).map(({ id }) => id).join('')
  assert.equal(ids({}), 'abcde')
  assert.deepEqual([ids({ facilities: ['Parking'] }), ids({ maxPaise: 100_000 }), ids({ minRating: 4 }), ids({ service: 'yoga' })], ['acde', 'abde', 'abce', 'abcd'])
  assert.equal(ids({ facilities: ['Parking'], maxPaise: 100_000, minRating: 4, service: 'yoga' }), 'a')
})

test('a membership pays only for the classes its plan names, and always for a gym time', () => {
  const member = { endDay: '2027-03-01', freeze: null, plan: { includesClasses: true }, rules: { services: ['yoga'] }, startDay: '2027-01-01', status: 'active', venue: { id: 'v' } }
  const at = (category) => ({ category, startsAt: '2027-01-05T01:00:00Z', venue: { id: 'v' } })
  const covers = (one, category) => m.coveringMembership([one], at(category), (kind) => kind) !== undefined
  assert.deepEqual(['yoga', 'zumba', 'gym_slot'].map((kind) => covers(member, kind)), [true, false, true])
  assert.deepEqual(['yoga', 'gym_slot'].map((kind) => covers({ ...member, plan: { includesClasses: false } }, kind)), [false, true])
})

test('the picture of the big card covers it on every phone, unstretched, with the subject beside the words', () => {
  for (const width of [248, 288, 328, 361, 380, 398, 448, 568, 736, 1000]) {
    for (const height of [width / m.BANNER_RATIO, 132, 160, 200].filter((one) => one >= width / m.BANNER_RATIO)) {
      const at = m.bannerPlace(width, height)
      const name = `${width} x ${height}`
      assert.ok(Math.abs(at.width / at.height - m.BANNER_RATIO) < 0.001, name)
      assert.ok(at.left <= 0 && at.left + at.width >= width - 0.01, `${name} sideways`)
      assert.ok(at.top <= 0.01 && at.top + at.height >= height - 0.01, `${name} up and down`)
      if (at.left > width - at.width) assert.ok(Math.abs(at.left + 0.57 * at.width - width / 2) < 0.01, `${name} words`)
    }
  }
  const phone = m.bannerPlace(361, 361 / m.BANNER_RATIO)
  assert.ok(Math.abs(phone.left) < 0.01 && Math.abs(phone.width - 361) < 0.01)
})

test('a phone shows two cards and four tiles in a row, a wide screen more, and none before its width is known', () => {
  assert.deepEqual([0, 298, 422, 559, 560, 860].map((width) => [m.columnsFor(width).cards, m.columnsFor(width).tiles]), [[2, 4], [2, 4], [2, 4], [2, 4], [3, 8], [4, 8]])
})
