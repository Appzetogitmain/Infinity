import assert from 'node:assert/strict'
import test from 'node:test'
import { drawnVehicle, modeOfService, takesPassengers } from './mode.ts'

test('a parcel is a delivery, the other trips are rides', () => {
  assert.deepEqual(['ride', 'parcel', 'outstation'].map(modeOfService), ['rides', 'delivery', 'rides'])
  assert.equal(takesPassengers(['parcel']), false)
  assert.equal(takesPassengers([]), false)
  assert.equal(takesPassengers(['parcel', 'outstation']), true)
})

test('deliveries draw the parcel bike, rides the own vehicle', () => {
  assert.equal(drawnVehicle('delivery', 'cab'), 'parcel')
  assert.equal(drawnVehicle('delivery', 'bike'), 'parcel')
  assert.equal(drawnVehicle('rides', 'bike'), 'bike')
  assert.equal(drawnVehicle('rides', 'cab'), 'cab')
})
