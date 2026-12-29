import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as m from './model.ts'

const on = (...list) => list.map((service) => ({ approvalStatus: 'approved', hours: 24, isOn: true, places: ['sofa_cleaning', 'home_organisation', 'concierge'].includes(service) ? ['home'] : ['shop'], rates: 1, rejectionReason: '', service }))
const labels = (tabs) => tabs.map(([, label]) => label).join(' / ')
const order = (more) => ({ duePaise: 0, hasSplitConsent: false, items: [], kind: 'collect', payBy: 'online', pickupBy: 'infinity', returnBy: 'infinity', status: 'pending', tasks: [], ...more })
const task = (more) => ({ by: 'infinity', failReason: '', leg: 'pickup', status: 'open', ...more })
const item = (more) => ({ isAccepted: true, isChecked: false, stage: 'washing', ...more })
const all = () => true
const only = (...list) => (permission) => list.includes(permission)

test('reads amounts, weights and times as people type them', () => {
  assert.equal(m.toPaise('79.5'), 7950)
  assert.equal(m.toPaise('-1'), undefined)
  assert.equal(m.toQuantity('6.4', 'kg'), 6400)
  assert.equal(m.toQuantity('6,4', 'kg'), 6400)
  assert.equal(m.toQuantity('1.5', 'piece'), undefined)
  assert.equal(m.toQuantity('3', 'pair'), 3000)
  assert.equal(m.fromQuantity(6400), '6.4')
  assert.equal(m.toTime('9:05'), '09:05')
  assert.equal(m.toTime('24:00'), undefined)
  assert.equal(m.rupees(179900), '₹1,799')
  assert.equal(m.rupees(77560), '₹775.60')
})

test('makes ids that the server accepts', () => {
  const ids = Array.from({ length: 50 }, m.newUuid)
  assert.equal(new Set(ids).size, 50)
  for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
})

test('the tabs follow from the services, as in the SOP', () => {
  assert.equal(labels(m.tabsFor(on('wash_fold', 'steam_ironing'), 'owner')), 'Home / Orders / Processing / Customers / More')
  assert.equal(labels(m.tabsFor(on('dry_cleaning'), 'owner')), 'Home / Orders / Garments / Customers / More')
  assert.equal(labels(m.tabsFor(on('tailoring'), 'manager')), 'Home / Orders / Fittings / Customers / More')
  assert.equal(labels(m.tabsFor(on('sofa_cleaning'), 'owner')), 'Home / Requests / Calendar / Customers / More')
  assert.equal(labels(m.tabsFor(on('wash_fold', 'subscription'), 'owner')), 'Home / Orders / Subscribers / Processing / More')
  assert.equal(labels(m.tabsFor(on('wash_fold', 'dry_cleaning', 'sofa_cleaning'), 'owner')), 'Home / Orders / Operations / Customers / More')
  assert.equal(labels(m.tabsFor(on('wash_fold'), 'rider')), 'Journeys / More')
  assert.equal(labels(m.tabsFor(on('wash_fold'), 'production')), 'Work / More')
})

test('shows only what can be done now', () => {
  assert.deepEqual(m.actionsFor(order({}), all), ['accept'])
  assert.deepEqual(m.actionsFor(order({}), only('work')), [])
  assert.deepEqual(m.actionsFor(order({ status: 'accepted', tasks: [task({ by: 'own' })] }), all), ['give-rider', 'receive'])
  assert.deepEqual(m.actionsFor(order({ status: 'collected', tasks: [task({ status: 'carrying' })] }), all), ['scan-in'])
  assert.deepEqual(m.actionsFor(order({ status: 'received' }), only('counter')), [])
  assert.deepEqual(m.actionsFor(order({ kind: 'visit', status: 'accepted' }), all), ['arrive'])
})

test('no work starts before it is paid or agreed as cash', () => {
  assert.deepEqual(m.actionsFor(order({ duePaise: 100, status: 'confirmed' }), all), ['money'])
  assert.deepEqual(m.actionsFor(order({ duePaise: 100, payBy: 'cash', status: 'confirmed' }), all), ['start', 'money'])
  assert.deepEqual(m.actionsFor(order({ status: 'confirmed' }), all), ['start'])
  assert.match(m.waitingFor(order({ duePaise: 100, status: 'confirmed' })), /payment/)
})

test('packs only what passed the check, and a part only when the customer agreed', () => {
  const half = [item({ isChecked: true, stage: 'quality_check' }), item({})]
  assert.deepEqual(m.actionsFor(order({ items: half, status: 'processing' }), all), [])
  assert.deepEqual(m.actionsFor(order({ hasSplitConsent: true, items: half, status: 'processing' }), all), ['pack'])
  assert.deepEqual(m.actionsFor(order({ items: [item({ isChecked: true, stage: 'quality_check' })], status: 'quality_check' }), all), ['pack'])
  assert.deepEqual(m.actionsFor(order({ items: [item({ isAccepted: false })], status: 'quality_check' }), all), [])
})

test('the way back has its own steps', () => {
  assert.deepEqual(m.actionsFor(order({ status: 'ready' }), all), ['send'])
  assert.deepEqual(m.actionsFor(order({ status: 'ready', tasks: [task({ leg: 'return' })] }), all), [])
  assert.deepEqual(m.actionsFor(order({ status: 'ready', tasks: [task({ leg: 'return', status: 'arrived' })] }), all), ['hand-out'])
  assert.deepEqual(m.actionsFor(order({ status: 'ready', tasks: [task({ by: 'counter', leg: 'return', status: 'assigned' })] }), all), ['release'])
  assert.deepEqual(m.actionsFor(order({ status: 'return_requested' }), all), ['send'])
  // Bags that could not be delivered come back to the shop.
  assert.deepEqual(m.actionsFor(order({ status: 'out_for_delivery', tasks: [task({ failReason: 'nobody there', leg: 'return', status: 'carrying' })] }), all), ['scan-in'])
  assert.deepEqual(m.actionsFor(order({ status: 'out_for_delivery', tasks: [task({ leg: 'return', status: 'carrying' })] }), all), [])
})

test('days, windows and labels', () => {
  const now = Date.parse('2026-12-28T06:00:00Z') // Monday, 11:30 in India
  const shop = { closeTime: '20:00', daysOff: [0], openTime: '09:00' }
  assert.deepEqual(m.nextDays(2, now), ['2026-12-28', '2026-12-29'])
  assert.deepEqual(m.hoursOn(shop, '2026-12-28', now), [12, 14, 16, 18])
  assert.deepEqual(m.hoursOn(shop, '2026-12-27', now), [])
  assert.equal(m.windowText('2026-12-29T04:30:00Z', '2026-12-28'), 'Tomorrow, 10 am – 12 pm')
  assert.equal(m.timeText('2026-12-28T13:35:00Z', '2026-12-28'), 'Today, 7:05 pm')
  assert.deepEqual(m.nextLabels('R', 2, ['R01', 'B01']), ['R02', 'R03'])
  assert.deepEqual(m.laterStages(['waiting', 'washing', 'quality_check', 'packed'], 'washing'), ['quality_check'])
})

test('the ticks of the sign-up choose the first services', () => {
  assert.deepEqual(m.suggested(['Washing', 'Carpets and curtains', 'Something else']), ['wash_fold', 'carpet_cleaning', 'curtain_cleaning'])
})
