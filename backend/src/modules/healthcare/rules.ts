import type { DayExceptions, WeekHours } from '@contracts/booking'
import { isOnline, type AppointmentMode, type DoctorInput, type HealthcareState } from '@contracts/healthcare'
import { openOn, overlap, type Span } from '@/core/booking/hours'
import { findStarts } from '@/core/booking/slots'

const HOUR = 3_600_000

export const shareOf = (paise: number, bps: number) => Math.round((paise * bps) / 10_000)

/* ---------- Online consultation ---------- */

const MINUTE = 60_000
/** When the call can be joined: a little before the start, and some time after the planned end. */
export const callWindow = ({ startAt, endAt }: { startAt: Date; endAt: Date }) => ({
  from: new Date(startAt.getTime() - 10 * MINUTE),
  until: new Date(endAt.getTime() + 15 * MINUTE),
})

type Terms = { paidPaise: number; startAt: Date; freeCancelHours: number; lateFeeBps: number; mode: string; clinicJoinedAt: Date | null }
/**
 * What is kept when the customer cancels late or does not come: a part of what was paid online. Nothing while the
 * clinic has not confirmed. A customer who pays at the clinic owes nothing, and neither does one whose doctor did not
 * come to the online consultation.
 */
export function lateFee({ paidPaise, startAt, freeCancelHours, lateFeeBps, mode, clinicJoinedAt }: Terms, status: HealthcareState, now = new Date()) {
  if (status !== 'confirmed' || startAt.getTime() - now.getTime() >= freeCancelHours * HOUR) return 0
  if (isOnline(mode as AppointmentMode) && !clinicJoinedAt && now >= startAt) return 0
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

type Unit = { id: string; busy: Span[] }
/**
 * Every time at which one of the units is free. A visit at home only has to start while the clinic is open, and its way
 * to the next visit is kept free. A check-up also has to end while it is open.
 */
export function freeUnitStarts(open: Span[], units: Unit[], work: { atHome: boolean; minutes: number; travelMinutes: number }, earliest: number) {
  const step = (work.atHome ? 30 : Math.min(work.minutes, 30)) * MINUTE
  const found: { start: number; end: number; busyUntil: number; unitId: string }[] = []
  for (const span of open) {
    for (let start = span.start; start < span.end; start += step) {
      const end = start + work.minutes * MINUTE
      const busyUntil = work.atHome ? end + work.travelMinutes * MINUTE : end
      if (start < earliest || (!work.atHome && end > span.end)) continue
      const unit = units.find(({ busy }) => !busy.some((taken) => taken.start < busyUntil && start < taken.end))
      if (unit) found.push({ start, end, busyUntil, unitId: unit.id })
    }
  }
  return found
}

type Identity = Pick<DoctorInput, 'name' | 'specialties' | 'qualification' | 'council' | 'registrationNumber'>
/** A change of what the admin checked is checked again. A new fee or photo is not. */
export const needsNewCheck = (before: Omit<Identity, 'specialties'> & { specialties: string[] }, after: Identity) =>
  (['name', 'qualification', 'council', 'registrationNumber'] as const).some((key) => before[key] !== after[key]) ||
  after.specialties.some((one) => !before.specialties.includes(one))

/* ---------- Chat consultation ---------- */

const CLINIC_READS_DAYS = 7
/** The customer can always read their own chat. The clinic only as long as it may read shared records. */
export const canReadChat = (side: 'customer' | 'clinic', status: string, endAt: Date, now = new Date()) =>
  side === 'customer' || (['confirmed', 'arrived', 'completed'].includes(status) && now.getTime() < endAt.getTime() + CLINIC_READS_DAYS * 24 * HOUR)

export function canWriteChat(status: string, times: { startAt: Date; endAt: Date }, now = new Date()) {
  const { from, until } = callWindow(times)
  return ['confirmed', 'arrived'].includes(status) && now >= from && now < until
}
