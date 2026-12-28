import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ageOf, inForm, maskDate, missingOf, problemsOf, recordLine, showWeight, toDay, toGrams, today, vaccinationLine } from './model.ts'
import * as m from './model.ts'

test('a date is typed as day, month and year', () => {
  assert.equal(maskDate('2412'), '24/12')
  assert.equal(maskDate('24122026xx9'), '24/12/2026')
  assert.equal(toDay('24/12/2026'), '2026-12-24')
  assert.equal(toDay(' '), '')
  for (const wrong of ['31/02/2026', '24/13/2026', '24/12/26', '2026-12-24', '00/01/2026']) assert.equal(toDay(wrong), undefined, wrong)
  assert.equal(inForm('2026-12-24'), '24/12/2026')
  assert.equal(inForm(null), '')
})

test('today is the day in India', () => {
  assert.equal(today(new Date('2026-12-25T18:30:00Z')), '2026-12-26')
})

test('a weight is typed in kilograms and kept in grams', () => {
  assert.equal(toGrams('28.5'), 28_500)
  assert.equal(toGrams('0,035'), 35)
  assert.equal(toGrams(''), null)
  for (const wrong of ['0', '-2', 'ten', '1.2345']) assert.equal(toGrams(wrong), undefined, wrong)
  assert.equal(showWeight(28_500), '28.5 kg')
  assert.equal(showWeight(35), '35 g')
})

test('the age counts whole months and years', () => {
  assert.equal(ageOf('2026-12-20', '2026-12-26'), 'less than a month')
  assert.equal(ageOf('2026-11-26', '2026-12-26'), '1 month')
  assert.equal(ageOf('2026-01-27', '2026-12-26'), '10 months')
  assert.equal(ageOf('2020-12-27', '2026-12-26'), '5 years')
})

test('the vaccination line warns a month ahead', () => {
  const on = (validUntil, isOverdue = false) => vaccinationLine({ name: 'Rabies', validUntil, isOverdue }, '2026-12-26')
  assert.deepEqual(on('2026-12-25', true), { label: 'Rabies is overdue', tone: 'off' })
  assert.deepEqual(on('2026-12-26'), { label: 'Rabies due today', tone: 'live' })
  assert.deepEqual(on('2026-12-27'), { label: 'Rabies due in 1 day', tone: 'live' })
  assert.deepEqual(on('2027-06-01'), { label: 'Vaccinated until 1 Jun 2027', tone: 'done' })
  assert.equal(vaccinationLine(null).tone, 'live')
})

test('what is missing is named', () => {
  assert.deepEqual(missingOf({ nextVaccination: null, weightGrams: null }), ['weight', 'vaccination'])
  assert.deepEqual(missingOf({ nextVaccination: { name: 'Rabies', validUntil: '2027-01-01', isOverdue: false }, weightGrams: 1 }), [])
})

test('a record is told in one line', () => {
  const record = { kind: 'vaccination', happenedOn: '2026-01-10', validUntil: '2027-01-10', batch: 'A1', writtenBy: 'Happy Paws' }
  assert.equal(recordLine(record), 'Given 10 Jan 2026 · until 10 Jan 2027 · batch A1 · by Happy Paws')
  assert.equal(recordLine({ kind: 'allergy', happenedOn: null, validUntil: null, batch: '', writtenBy: null }), '')
})

test('a field shows its first problem', () => {
  assert.deepEqual(problemsOf([{ path: ['name'], message: 'first' }, { path: ['name'], message: 'second' }]), { name: 'first' })
})

test('times are those of India, and only those still to come can be chosen', () => {
  assert.equal(m.showClock('2027-01-04T04:00:00.000Z'), '9:30 am')
  assert.equal(m.dayName('2027-01-04', '2027-01-04'), 'Today')
  assert.equal(m.dayName('2027-01-05', '2027-01-04'), 'Tomorrow')
  assert.equal(m.dayName('2027-01-06', '2027-01-04'), 'Wed 6 Jan')
  const late = m.halfHours('2027-01-04', new Date('2027-01-04T14:50:00Z'))
  assert.deepEqual(late, ['2027-01-04T15:00:00.000Z', '2027-01-04T15:30:00.000Z'])
  assert.equal(m.halfHours('2027-01-05', new Date('2027-01-04T14:50:00Z')).length, 31)
})

test('a booking stays on the first page until it is paid', () => {
  assert.equal(m.isCurrent({ duePaise: 0, status: 'confirmed' }), true)
  assert.equal(m.isCurrent({ duePaise: 500, status: 'completed' }), true)
  assert.equal(m.isCurrent({ duePaise: 0, status: 'completed' }), false)
  assert.equal(m.isCurrent({ duePaise: 0, status: 'unfilled' }), false)
})

test('the timeline ends for what did not happen', () => {
  assert.equal(m.bookingStep('in_service'), 3)
  assert.equal(m.bookingStep('refused'), -1)
  assert.equal(m.walkStep('incident'), 3)
})

test('the price fits the size of the pet', () => {
  const any = { minutes: 30, pricePaise: 100, size: 'any', species: 'dog' }
  const large = { minutes: 60, pricePaise: 200, size: 'large', species: 'dog' }
  assert.equal(m.priceOf([any, large], { size: 'large', species: 'dog' }), large)
  assert.equal(m.priceOf([any, large], { size: 'small', species: 'dog' }), any)
  assert.equal(m.priceOf([any, large], { size: 'small', species: 'cat' }), null)
  assert.equal(m.walkTotal({ extraPetPaise: 50, pricePaise: 200 }, 3), 300)
})

test('a stay has its steps and words', () => {
  assert.equal(m.stayStep('emergency'), 3)
  assert.equal(m.stayStep('declined'), -1)
  assert.equal(m.isCurrent({ duePaise: 0, status: 'ready_for_pickup' }), true)
  assert.equal(m.nightWords(1), '1 night')
  assert.equal(m.stayCancelWords(3, '₹500'), 'Cancelling is free until 3 days before; later one night, ₹500, is kept.')
  assert.equal(m.toPaise('5000'), 500_000)
  assert.equal(m.toPaise('a lot'), undefined)
})
