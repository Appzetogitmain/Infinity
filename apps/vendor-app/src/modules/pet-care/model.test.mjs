import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as m from './model.ts'

test('a price is typed in rupees and kept in paise', () => {
  assert.equal(m.toPaise('120.50'), 12_050)
  assert.equal(m.toPaise('0'), 0)
  for (const wrong of ['', '-1', '1,200', '12.345']) assert.equal(m.toPaise(wrong), undefined, wrong)
  assert.equal(m.inForm(12_050), '120.5')
})

test('every offer of the sign-up is a work here, and each work can be offered', () => {
  const list = readFileSync(new URL('../../../../../shared/contracts/partners.ts', import.meta.url), 'utf8').match(/'pet-care': \[('Veterinary'.*)\]/)[1]
  const offers = [...list.matchAll(/'([^']+)'/g)].map(([, offer]) => offer)
  const works = offers.map((offer) => m.worksOf([offer])[0])
  assert.ok(works.every(Boolean), offers.join(', '))
  assert.equal(new Set(works).size, 13)
  assert.deepEqual(m.worksOf(['Walking', 'Something new']), ['walking'])
})

test('a date is typed as day, month and year', () => {
  assert.equal(m.maskDate('31032027'), '31/03/2027')
  assert.equal(m.toDay('31/03/2027'), '2027-03-31')
  for (const wrong of ['', '31/02/2027', '2027-03-31', '1/3/2027']) assert.equal(m.toDay(wrong), undefined, wrong)
  assert.equal(m.dayInForm('2027-03-31'), '31/03/2027')
})

test('languages are a list without doubles', () => {
  assert.deepEqual(m.toList('Hindi, English ,, Hindi'), ['Hindi', 'English'])
})

test('a needed paper is missing until it is sent', () => {
  const needed = ['identity', 'vet_registration']
  assert.deepEqual(m.missingPapers(needed, [{ kind: 'identity' }, { kind: 'other' }]), ['vet_registration'])
  assert.deepEqual(m.missingPapers(needed, [{ kind: 'vet_registration' }, { kind: 'identity' }]), [])
})

test('a registration is warned about a month ahead, and when it ended', () => {
  const on = (registrationUntil, works = ['veterinary']) => m.registrationWarning({ registrationUntil, works }, '2026-12-26')
  assert.match(on('2026-12-25'), /ended on 25 Dec 2026/)
  assert.match(on('2026-12-26'), /ends on 26 Dec 2026/)
  assert.equal(on('2027-03-31'), '')
  assert.equal(on(null, ['grooming']), '')
})

test('times are those of India', () => {
  assert.equal(m.showClock('2026-12-24T04:00:00.000Z'), '9:30 am')
  assert.equal(m.showClock('2026-12-24T18:35:00.000Z'), '12:05 am')
  assert.equal(m.showTime('2026-12-24T07:00:00.000Z', '2026-12-24'), 'Today, 12:30 pm')
  assert.equal(m.showTime('2026-12-24T07:00:00.000Z', '2026-12-23'), 'Tomorrow, 12:30 pm')
  assert.equal(m.showTime('2026-12-24T19:00:00.000Z', '2026-12-20'), '25 Dec 2026, 12:30 am')
  assert.equal(m.addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(m.maskClock('0930'), '09:30')
})

test('the time to answer runs out', () => {
  const now = Date.parse('2026-12-24T04:00:00Z')
  assert.equal(m.timeLeft('2026-12-24T04:10:00Z', now), '10 min left')
  assert.equal(m.timeLeft('2026-12-24T06:05:00Z', now), '2 h 5 min left')
  assert.equal(m.timeLeft('2026-12-24T03:59:00Z', now), 'Time is over')
})

test('money and weight', () => {
  assert.equal(m.rupees(1_234_550), '₹12,345.50')
  assert.equal(m.rupees(-5_000), '−₹50')
  assert.equal(m.toGrams('28.5'), 28_500)
  for (const wrong of ['', '0', 'heavy', '9999']) assert.equal(m.toGrams(wrong), undefined, wrong)
})

test('only a walk that goes on is followed', () => {
  assert.equal(m.isTracked('in_progress'), true)
  assert.equal(m.isTracked('incident'), true)
  for (const state of ['assigned', 'pet_received', 'returned']) assert.equal(m.isTracked(state), false, state)
  assert.equal(m.isOpen('completed'), false)
})
