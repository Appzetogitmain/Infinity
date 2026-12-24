import { describe, expect, it } from 'vitest'
import { enquirySchema, openTicketSchema, updateTicketSchema } from '@contracts/support'
import { ApiError } from '../../utils/ApiError'
import { statusAfterReply, subjectOf, ticketNumber } from './support.rules'

describe('ticket numbers', () => {
  it('are short and easy to read out', () => {
    for (let i = 0; i < 200; i++) expect(ticketNumber()).toMatch(/^T-[2-9A-HJ-NP-Z]{6}$/)
  })

  it('use the letter that was picked', () => {
    expect(ticketNumber(() => 0)).toBe('T-222222')
    expect(ticketNumber((size) => size - 1)).toBe('T-ZZZZZZ')
  })
})

describe('status after a message', () => {
  it('opens a resolved ticket again when the person writes', () => {
    expect(statusAfterReply('resolved', 'account')).toBe('open')
    expect(statusAfterReply('open', 'account')).toBe('open')
    expect(statusAfterReply('in_progress', 'account')).toBe('in_progress')
  })

  it('shows that staff are working on it after their first answer', () => {
    expect(statusAfterReply('open', 'staff')).toBe('in_progress')
    expect(statusAfterReply('in_progress', 'staff')).toBe('in_progress')
    expect(statusAfterReply('resolved', 'staff')).toBe('resolved')
  })

  it('takes no message on a closed ticket', () => {
    for (const from of ['account', 'staff'] as const) {
      expect(() => statusAfterReply('closed', from)).toThrowError(ApiError)
    }
  })
})

describe('the subject of an enquiry', () => {
  it('is the first line of the message', () => {
    expect(subjectOf('  Do you deliver   here?\nI live near the station.')).toBe('Do you deliver here?')
  })

  it('is cut when the line is long', () => {
    const subject = subjectOf('word '.repeat(40))
    expect(subject.length).toBeLessThanOrEqual(80)
    expect(subject.endsWith('…')).toBe(true)
  })
})

describe('support contracts', () => {
  const ticket = { subject: 'Order arrived late', message: 'It came an hour after the promised time.' }
  const id = '019b0000-0000-7000-8000-000000000001'

  it('fills in the defaults of a plain ticket', () => {
    expect(openTicketSchema.parse(ticket)).toMatchObject({ kind: 'ticket', module: '', topic: '', photo: '' })
  })

  it('needs an order for order help', () => {
    expect(openTicketSchema.safeParse({ ...ticket, kind: 'order_help' }).success).toBe(false)
    expect(openTicketSchema.safeParse({ ...ticket, kind: 'order_help', orderId: id }).success).toBe(true)
  })

  it('needs both the type and the id of what a complaint is about', () => {
    expect(openTicketSchema.safeParse({ ...ticket, kind: 'complaint', subjectType: 'restaurant' }).success).toBe(false)
    expect(openTicketSchema.safeParse({ ...ticket, kind: 'complaint', subjectId: id }).success).toBe(false)
    expect(
      openTicketSchema.safeParse({ ...ticket, kind: 'complaint', subjectType: 'restaurant', subjectId: id }).success
    ).toBe(true)
  })

  it('refuses a photo that is not https or a stored file', () => {
    expect(openTicketSchema.safeParse({ ...ticket, photo: 'http://example.com/a.jpg' }).success).toBe(false)
    expect(openTicketSchema.safeParse({ ...ticket, photo: '/files/public/support/a.jpg' }).success).toBe(true)
  })

  it('keeps an enquiry short', () => {
    const enquiry = { name: 'Asha', phone: '98765 43210', message: 'Do you deliver in my area?' }
    expect(enquirySchema.parse(enquiry)).toMatchObject({ phone: '9876543210', module: '' })
    expect(enquirySchema.safeParse({ ...enquiry, message: 'x'.repeat(1001) }).success).toBe(false)
    expect(enquirySchema.safeParse({ ...enquiry, name: 'x'.repeat(81) }).success).toBe(false)
    expect(enquirySchema.safeParse({ ...enquiry, module: 'Food!' }).success).toBe(false)
  })

  it('refuses an empty change', () => {
    expect(updateTicketSchema.safeParse({}).success).toBe(false)
    expect(updateTicketSchema.safeParse({ assigneeId: null }).success).toBe(true)
    expect(updateTicketSchema.safeParse({ status: 'done' }).success).toBe(false)
  })
})
