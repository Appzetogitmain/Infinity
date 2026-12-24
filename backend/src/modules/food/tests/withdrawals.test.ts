import { describe, expect, it } from 'vitest'
import {
  payWithdrawalSchema, rejectWithdrawalSchema, taxSummaryQuerySchema, withdrawalInputSchema, withdrawalStatuses,
} from '@contracts/food/withdrawals'
import { canMove, indianDay, isOpen, monthDays, openStatuses, requestablePaise, requestProblem, statusesBefore } from '../withdrawals'

const none = { duePaise: 0, openPaise: 0, open: 0 }

describe('how much can be requested', () => {
  it('is what is due, less what waiting requests already ask for', () => {
    expect(requestablePaise(50_000, 0)).toBe(50_000)
    expect(requestablePaise(50_000, 20_000)).toBe(30_000)
    expect(requestablePaise(50_000, 50_000)).toBe(0)
  })

  it('is never below zero, such as after a payout was recorded while a request waited', () => {
    expect(requestablePaise(10_000, 25_000)).toBe(0)
  })
})

describe('asking for a payout', () => {
  it('allows any amount up to what is due', () => {
    expect(requestProblem(1, { ...none, duePaise: 50_000 })).toBeNull()
    expect(requestProblem(49_999, { ...none, duePaise: 50_000 })).toBeNull()
    expect(requestProblem(50_000, { ...none, duePaise: 50_000 })).toBeNull()
  })

  it('refuses more than is due and says how much is possible', () => {
    expect(requestProblem(50_001, { ...none, duePaise: 50_000 })).toEqual({
      field: 'amountPaise',
      message: 'You can ask for at most Rs 500.00.',
    })
  })

  it('refuses zero, an amount below zero and a part of a paisa', () => {
    for (const amount of [0, -100, 10.5, Number.NaN]) {
      expect(requestProblem(amount, { ...none, duePaise: 50_000 })).toMatchObject({ field: 'amountPaise' })
    }
  })

  it('refuses when nothing is due', () => {
    expect(requestProblem(100, none)).toMatchObject({ field: 'amountPaise', message: 'Nothing is due to you right now.' })
  })

  it('refuses a second request while one waits, whatever the amount', () => {
    const waiting = { duePaise: 50_000, openPaise: 10_000, open: 1 }
    // Not a mistake in a field: the form is right, it is only too early.
    expect(requestProblem(5_000, waiting)).toMatchObject({ field: null })
    expect(requestProblem(40_000, waiting)).toMatchObject({ field: null })
  })
})

describe('which changes are allowed', () => {
  it('lets the owner take back only a request nobody answered', () => {
    expect(canMove('requested', 'cancelled', 'owner')).toBe(true)
    expect(canMove('approved', 'cancelled', 'owner')).toBe(false)
    expect(statusesBefore('cancelled', 'owner')).toEqual(['requested'])
  })

  it('never lets the owner approve, reject or pay', () => {
    for (const from of withdrawalStatuses) {
      for (const to of ['approved', 'rejected', 'paid'] as const) expect(canMove(from, to, 'owner')).toBe(false)
    }
  })

  it('lets an admin approve or reject a new request, but not cancel it', () => {
    expect(canMove('requested', 'approved', 'admin')).toBe(true)
    expect(canMove('requested', 'rejected', 'admin')).toBe(true)
    expect(canMove('requested', 'cancelled', 'admin')).toBe(false)
  })

  it('pays only an approved request', () => {
    expect(statusesBefore('paid', 'admin')).toEqual(['approved'])
    expect(canMove('requested', 'paid', 'admin')).toBe(false)
  })

  it('can still reject an approved request', () => {
    expect(statusesBefore('rejected', 'admin')).toEqual(['requested', 'approved'])
  })

  it('never changes a request that is paid, rejected or cancelled', () => {
    for (const from of ['paid', 'rejected', 'cancelled'] as const) {
      for (const to of withdrawalStatuses) {
        expect(canMove(from, to, 'admin')).toBe(false)
        expect(canMove(from, to, 'owner')).toBe(false)
      }
    }
  })

  it('never moves a request to the status it already has, or from a status it does not know', () => {
    for (const status of withdrawalStatuses) expect(canMove(status, status, 'admin')).toBe(false)
    expect(canMove('pending', 'approved', 'admin')).toBe(false)
  })

  it('counts a request as open until it is paid or closed', () => {
    expect(openStatuses).toEqual(['requested', 'approved'])
    expect(withdrawalStatuses.filter(isOpen)).toEqual(['requested', 'approved'])
  })
})

describe('days and months in Indian time', () => {
  it('is already the next day in India late in the evening by UTC', () => {
    expect(indianDay(Date.parse('2026-12-24T18:29:59Z'))).toBe('2026-12-24')
    expect(indianDay(Date.parse('2026-12-24T18:30:00Z'))).toBe('2026-12-25')
  })

  it('gives the first and the last day of a month', () => {
    expect(monthDays('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(monthDays('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' })
    expect(monthDays('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
    expect(monthDays('2026-04')).toEqual({ from: '2026-04-01', to: '2026-04-30' })
  })

  it('takes only a real month', () => {
    expect(taxSummaryQuerySchema.safeParse({ month: '2026-12' }).success).toBe(true)
    for (const month of ['2026-13', '2026-00', '2026-1', '26-12', '2026-12-01', '']) {
      expect(taxSummaryQuerySchema.safeParse({ month }).success).toBe(false)
    }
  })
})

describe('the details of a request', () => {
  const bank = { kind: 'bank', holder: 'Asha Foods', number: '123456789012', ifsc: 'HDFC0001234' }
  const input = (account: unknown, amountPaise: unknown = 50_000) => withdrawalInputSchema.safeParse({ amountPaise, account })

  it('takes a bank account, and tidies what was typed', () => {
    const parsed = input({ ...bank, holder: '  Asha Foods ', number: '1234 5678 9012', ifsc: ' hdfc0001234 ' })
    expect(parsed.success && parsed.data).toMatchObject({ account: bank, note: '' })
  })

  it('refuses an account number or an IFSC of the wrong shape', () => {
    for (const number of ['12345678', '1234567890123456789', '12345678901a', '']) expect(input({ ...bank, number }).success).toBe(false)
    // The fifth character of an IFSC is always a zero.
    for (const ifsc of ['HDFC1001234', 'HDF00012345', 'HDFC000123', 'HDFC00012345', '']) expect(input({ ...bank, ifsc }).success).toBe(false)
    expect(input({ ...bank, holder: 'A' }).success).toBe(false)
  })

  it('takes a UPI ID in any letter case', () => {
    const parsed = input({ kind: 'upi', upiId: ' Asha.Foods@OkHDFC ' })
    expect(parsed.success && parsed.data.account).toEqual({ kind: 'upi', upiId: 'asha.foods@okhdfc' })
  })

  it('refuses a UPI ID that is not one', () => {
    for (const upiId of ['asha', 'asha@', '@okhdfc', 'asha foods@okhdfc', 'asha@ok hdfc', 'a@b@c']) {
      expect(input({ kind: 'upi', upiId }).success).toBe(false)
    }
  })

  it('needs one of the two ways to be paid', () => {
    expect(input({ kind: 'cash' }).success).toBe(false)
    expect(input(undefined).success).toBe(false)
  })

  it('takes only whole paise above zero', () => {
    for (const amount of [0, -1, 10.5, '500', 2_000_000_001]) expect(input(bank, amount).success).toBe(false)
  })

  it('needs a reason to reject, and a known method to pay', () => {
    expect(rejectWithdrawalSchema.safeParse({ reason: ' no ' }).success).toBe(false)
    expect(rejectWithdrawalSchema.safeParse({ reason: 'The account name does not match.' }).success).toBe(true)
    expect(payWithdrawalSchema.parse({ method: 'upi' })).toEqual({ method: 'upi', reference: '', note: '' })
    expect(payWithdrawalSchema.safeParse({ method: 'cheque' }).success).toBe(false)
  })
})
