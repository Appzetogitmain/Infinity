import assert from 'node:assert/strict'
import test from 'node:test'
import { search } from './search.ts'

const cases = {
  cab: 'mobility',
  'Book a cab.': 'mobility',
  train: 'mobility',
  car: 'mobility repairs',
  burgers: 'food',
  'I want to order food': 'food',
  khana: 'food',
  gro: 'grocery',
  groceries: 'grocery',
  sabzi: 'grocery',
  'home cleaning': 'home-services',
  'home service': 'home-services',
  plumbers: 'home-services repairs',
  electrician: 'home-services repairs',
  'mobile repair': 'repairs',
  'AC repair': 'repairs',
  'mujhe doctor chahiye': 'healthcare pet-care',
  physiotherapist: 'healthcare',
  gym: 'fitness',
  'personal trainer': 'fitness',
  'pet food': 'pet-care',
  dogs: 'pet-care',
  warehouse: 'warehousing',
  'wholesale grocery': 'b2b',
  haircut: 'beauty',
  'dry cleaning': 'laundry',
  tailoring: 'laundry',
  xyz: '',
  '': '',
}

for (const [text, ids] of Object.entries(cases)) {
  test(`"${text}" finds ${ids || 'nothing'}`, () => assert.equal(search(text).join(' '), ids))
}
