import { describe, expect, it } from 'vitest'
import { bookSchema, doctorInputSchema, healthcareSettingsSchema } from '@contracts/healthcare'
import { startOfDate } from '@/core/booking/hours'
import { defineOrderFlow } from '@/core/orders/order-flow'
import { healthcareFlow } from '../healthcare.flow'
import { photoEnding } from '../photos'
import { doctorOpen, dueOf, freeStarts, lateFee, needsNewCheck, settle } from '../rules'

const HOUR = 3_600_000
/** A Monday. */
const date = '2026-12-28'
const at = (hour: number) => startOfDate(date) + hour * HOUR
const span = (from: number, to: number) => ({ start: at(from), end: at(to) })
const week = (open: string, close: string) => ({ Monday: [{ open, close }] })

describe('free times of a doctor', () => {
  const place = { hours: week('10:00', '14:00'), exceptions: [] }

  it('uses the hours of the clinic when the doctor has none', () => {
    expect(doctorOpen(date, place, { hours: null, exceptions: [] })).toEqual([span(10, 14)])
  })
  it('is never open while the clinic is closed', () => {
    expect(doctorOpen(date, place, { hours: week('12:00', '18:00'), exceptions: [] })).toEqual([span(12, 14)])
    const closed = { ...place, exceptions: [{ date, slots: [], reason: 'Holiday' }] }
    expect(doctorOpen(date, closed, { hours: week('12:00', '18:00'), exceptions: [] })).toEqual([])
  })
  it('respects a day off of the doctor', () => {
    expect(doctorOpen(date, place, { hours: null, exceptions: [{ date, slots: [], reason: '' }] })).toEqual([])
  })
  it('leaves out what is taken, over, or longer than the day', () => {
    const starts = (busy: { start: number; end: number }[], earliest = 0) => freeStarts([span(10, 14)], busy, 60, earliest).map(({ start }) => start)
    expect(starts([])).toEqual([at(10), at(11), at(12), at(13)])
    expect(starts([span(11, 12)])).toEqual([at(10), at(12), at(13)])
    expect(starts([], at(11) + 1)).toEqual([at(12), at(13)])
    expect(freeStarts([span(10, 11)], [], 90, 0)).toEqual([])
  })
})

describe('money', () => {
  const terms = { paidPaise: 50_000, startAt: new Date(at(12)), freeCancelHours: 2, lateFeeBps: 2_000 }

  it('keeps a fee only for a late cancel of a confirmed and paid appointment', () => {
    expect(lateFee(terms, 'confirmed', new Date(at(10)))).toBe(0)
    expect(lateFee(terms, 'confirmed', new Date(at(10) + 1))).toBe(10_000)
    expect(lateFee(terms, 'requested', new Date(at(11)))).toBe(0)
    expect(lateFee({ ...terms, paidPaise: 0 }, 'confirmed', new Date(at(11)))).toBe(0)
  })
  it('settles online and at the clinic', () => {
    expect(settle(50_000, 50_000, 1_000)).toEqual({ collectPaise: 0, refundPaise: 0, commissionPaise: 5_000, clinicPaise: 45_000 })
    // The clinic took the cash, so it owes the commission.
    expect(settle(50_000, 0, 1_000)).toEqual({ collectPaise: 50_000, refundPaise: 0, commissionPaise: 5_000, clinicPaise: -5_000 })
  })
  it('has nothing to pay after the end', () => {
    expect(dueOf('confirmed', 50_000, 0)).toBe(50_000)
    expect(dueOf('confirmed', 50_000, 50_000)).toBe(0)
    expect(dueOf('cancelled', 50_000, 0)).toBe(0)
  })
  it('takes no commission and no late fee until an admin sets them', () => {
    expect(healthcareSettingsSchema.parse({})).toMatchObject({ commissionBps: 0, lateFeeBps: 0 })
  })
})

describe('checks', () => {
  const doctor = { name: 'Asha Rao', specialties: ['general' as const], qualification: 'MBBS', council: 'MP Medical Council', registrationNumber: 'MP-1' }

  it('checks a doctor again when the registration or specialty changes', () => {
    expect(needsNewCheck(doctor, doctor)).toBe(false)
    expect(needsNewCheck(doctor, { ...doctor, registrationNumber: 'MP-2' })).toBe(true)
    expect(needsNewCheck(doctor, { ...doctor, specialties: ['general', 'heart'] })).toBe(true)
    expect(needsNewCheck({ ...doctor, specialties: ['general', 'heart'] }, doctor)).toBe(false)
  })
  it('needs a registration number for every doctor', () => {
    const input = { ...doctor, experienceYears: 5, feePaise: 50_000, minutes: 15 }
    expect(doctorInputSchema.safeParse(input).success).toBe(true)
    expect(doctorInputSchema.safeParse({ ...input, registrationNumber: '' }).success).toBe(false)
  })
  it('drops symptoms that an app would send', () => {
    const parsed = bookSchema.parse({
      doctorId: '01890000-0000-7000-8000-000000000000', startAt: '2026-12-28T05:00:00.000Z', payBy: 'clinic', expectedFeePaise: 0,
      patient: { name: 'Ravi', age: 30, phone: '9000000001', symptoms: 'Fever' },
    })
    expect(parsed.patient).not.toHaveProperty('symptoms')
  })
  it('has a valid flow and knows photos by their bytes', () => {
    expect(() => defineOrderFlow(healthcareFlow)).not.toThrow()
    expect(photoEnding(Uint8Array.of(0xff, 0xd8, 0xff, 0))).toBe('.jpg')
    expect(photoEnding(Uint8Array.from([...'<svg>'].map((one) => one.charCodeAt(0))))).toBeUndefined()
  })
})
