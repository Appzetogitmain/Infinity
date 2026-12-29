import type { DayExceptions, WeekHours } from '@contracts/booking'
import type { DoctorInput, HealthcareState } from '@contracts/healthcare'
import { openOn, overlap, type Span } from '@/core/booking/hours'
import { findStarts } from '@/core/booking/slots'

const HOUR = 3_600_000

export const shareOf = (paise: number, bps: number) => Math.round((paise * bps) / 10_000)

type Terms = { paidPaise: number; startAt: Date; freeCancelHours: number; lateFeeBps: number }
/**
 * What is kept when the customer cancels late or does not come: a part of what was paid online. Nothing while the
 * clinic has not confirmed. A customer who pays at the clinic owes nothing.
 */
export function lateFee({ paidPaise, startAt, freeCancelHours, lateFeeBps }: Terms, status: HealthcareState, now = new Date()) {
  if (status !== 'confirmed' || startAt.getTime() - now.getTime() >= freeCancelHours * HOUR) return 0
  return shareOf(paidPaise, lateFeeBps)
}

/** How a completed appointment is settled between the customer, the clinic and the platform. */
export function settle(feePaise: number, paidPaise: number, commissionBps: number) {
  const onlinePaise = Math.min(paidPaise, feePaise)
  const commissionPaise = shareOf(feePaise, commissionBps)
  return {
    collectPaise: feePaise - onlinePaise,
    refundPaise: paidPaise - onlinePaise,
    commissionPaise,
    /** Below zero: the clinic took the money itself and owes the commission. */
    clinicPaise: onlinePaise - commissionPaise,
  }
}

/** What is still to be paid. */
export function dueOf(status: string, feePaise: number, paidPaise: number, collectedPaise = 0) {
  const isOpen = ['awaiting_payment', 'requested', 'confirmed', 'arrived'].includes(status)
  return isOpen ? Math.max(0, feePaise - paidPaise - collectedPaise) : 0
}

type Hours = { hours: unknown; exceptions: unknown }
/** When the doctor sees patients on a date: never while the clinic is closed. */
export function doctorOpen(date: string, place: Hours, doctor: Hours): Span[] {
  const placeHours = place.hours as WeekHours
  const open = openOn(date, placeHours, place.exceptions as DayExceptions)
  return overlap(open, openOn(date, (doctor.hours as WeekHours | null) ?? placeHours, doctor.exceptions as DayExceptions))
}

/** Every free time of one doctor inside `open`, one after the other. */
export function freeStarts(open: Span[], busy: Span[], minutes: number, earliest: number) {
  const work = { minutes, gapMinutes: 0, finishMinutes: 0, cleanupMinutes: 0, isGapFree: false }
  // Core asks for a room too. A doctor has their own, so it is always free.
  const step = { work, people: [{ id: 'doctor', open, busy }], places: [{ id: 'room', open, busy: [] }] }
  return findStarts([step], open, minutes, earliest).map(({ start }) => ({ start, end: start + minutes * 60_000 }))
}

type Identity = Pick<DoctorInput, 'name' | 'specialties' | 'qualification' | 'council' | 'registrationNumber'>
/** A change of what the admin checked is checked again. A new fee or photo is not. */
export const needsNewCheck = (before: Omit<Identity, 'specialties'> & { specialties: string[] }, after: Identity) =>
  (['name', 'qualification', 'council', 'registrationNumber'] as const).some((key) => before[key] !== after[key]) ||
  after.specialties.some((one) => !before.specialties.includes(one))
