import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as m from './model.ts'

const form = { name: 'Fresh Wash', owner: 'Asha', services: ['Washing', 'Ironing'], address: '5 Test Road', city: 'Indore', pincode: '452001', gst: '', about: '' }

test('a filled form is sent as one readable request', () => {
  const request = m.toRequest('laundry', m.formSchema.parse(form), '9000000001')
  assert.equal(request.subject, 'Partner registration: Fresh Wash')
  assert.equal(request.message, 'Business: Fresh Wash\nOwner: Asha\nPhone: +91 9000000001\nServices: Washing, Ironing\nAddress: 5 Test Road, Indore 452001')
  assert.equal(request.module, 'laundry')
})

test('the longest form still fits the limits of the server', () => {
  for (const [module, all] of Object.entries(m.services)) {
    const longest = { ...form, name: 'n'.repeat(80), owner: 'o'.repeat(80), services: [...all], address: 'a'.repeat(200), city: 'c'.repeat(60), gst: '23ABCDE1234F1Z5', about: 'b'.repeat(500) }
    const { message, subject, topic } = m.toRequest(module, m.formSchema.parse(longest), '9000000001')
    // The limits of openTicketSchema in shared/contracts/support.ts.
    assert.ok(message.length <= 2000 && subject.length <= 120 && topic.length <= 40, module)
  }
})

test('says which fields are wrong', () => {
  const wrong = (changes) => m.formSchema.safeParse({ ...form, ...changes }).error?.issues.map(({ path }) => path[0]) ?? []
  assert.deepEqual(wrong({}), [])
  assert.deepEqual(wrong({ name: ' ', services: [], pincode: '012345' }), ['name', 'services', 'pincode'])
  assert.deepEqual(wrong({ gst: '123' }), ['gst'])
  assert.deepEqual(wrong({ gst: '23abcde1234f1z5' }), [])
})
