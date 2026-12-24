import { describe, expect, it } from 'vitest'
import { withdrawMethodInputSchema, type MethodField } from '@contracts/grocery/withdrawals'
import { amountProblem, readDetails, statusesBefore, storeBalance } from '../withdrawals'

describe('what is due to a store', () => {
  it('is nothing for cash orders, because the store already has the money', () => {
    expect(storeBalance(90_00, 105_00, 0)).toEqual({ earnedPaise: 90_00, cashPaise: 105_00, paidPaise: 0, duePaise: 0 })
  })

  it('is the share of orders the platform was paid for, less what was paid', () => {
    expect(storeBalance(90_00, 0, 30_00).duePaise).toBe(60_00)
  })
})

describe('asking for a payout', () => {
  it('allows up to what is due and not below the minimum', () => {
    expect(amountProblem(50_00, 50_00, 10_00)).toBe('')
    expect(amountProblem(50_01, 50_00, 10_00)).toBe('You can ask for at most Rs 50.00.')
    expect(amountProblem(9_99, 50_00, 10_00)).toBe('The smallest payout is Rs 10.00.')
  })

  it('refuses when nothing is due, and amounts that are not whole paise above zero', () => {
    expect(amountProblem(1, 0, 0)).toBe('Nothing is due to you right now.')
    for (const amount of [0, -5, 1.5, NaN]) expect(amountProblem(amount, 50_00, 0)).toBe('Enter an amount above zero.')
  })

  it('is paid only after it was approved, and taken back only before an answer', () => {
    expect(statusesBefore.paid).toEqual(['approved'])
    expect(statusesBefore.cancelled).toEqual(['requested'])
  })
})

describe('what a seller fills in', () => {
  const field = (name: string, type: MethodField['type'], isRequired = true): MethodField => ({ name, type, isRequired, placeholder: '' })
  const fields = [field('Account number', 'digits'), field('IFSC', 'text'), field('Email', 'email', false)]

  it('is kept in the order of the method, without spaces in numbers and without unknown fields', () => {
    expect(readDetails(fields, { IFSC: ' TEST0000001 ', 'Account number': '1111 2222-3333', Other: 'x' })).toEqual({
      details: [
        { name: 'Account number', value: '111122223333' },
        { name: 'IFSC', value: 'TEST0000001' },
      ],
      problems: {},
    })
  })

  it('names each field that is missing or wrong', () => {
    expect(readDetails(fields, { 'Account number': '12a', Email: 'nobody' }).problems).toEqual({
      'Account number': 'Use digits only.',
      IFSC: 'Fill this in.',
      Email: 'Enter an email address.',
    })
  })

  it('does not take a value that every object has by itself', () => {
    expect(readDetails([field('constructor', 'text')], {}).problems).toEqual({ constructor: 'Fill this in.' })
  })
})

describe('a withdrawal method', () => {
  const method = { name: 'Bank transfer', fields: [{ name: 'IFSC' }] }
  it('cannot be the default while it is off, or have the same field twice', () => {
    expect(withdrawMethodInputSchema.safeParse(method).success).toBe(true)
    expect(withdrawMethodInputSchema.safeParse({ ...method, isActive: false, isDefault: true }).success).toBe(false)
    expect(withdrawMethodInputSchema.safeParse({ ...method, fields: [{ name: 'IFSC' }, { name: 'ifsc' }] }).success).toBe(false)
  })
})
