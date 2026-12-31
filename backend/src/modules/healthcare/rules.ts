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
export function settle(feePaise: number, paidPaise: number, commissionBps: number, couponPaise = 0) {
  const onlinePaise = Math.min(paidPaise, feePaise)
  // The platform pays the coupon, so the clinic earns, and pays commission on, its own price.
  const commissionPaise = shareOf(feePaise + couponPaise, commissionBps)
  return {
    collectPaise: feePaise - onlinePaise,
    refundPaise: paidPaise - onlinePaise,
    commissionPaise,
    /** Below zero: the clinic took the money itself and owes the commission. */
    clinicPaise: onlinePaise + couponPaise - commissionPaise,
  }
}

type Moved = { paidPaise: number; collectedPaise: number; refundPaise: number; commissionPaise: number; couponPaise: number }
/** What an ended appointment brought the clinic, or many of them together. One that was not held brings at most a late fee, and no coupon. */
export function earningsOf({ paidPaise, collectedPaise, refundPaise, commissionPaise, couponPaise }: Moved, isCompleted: boolean) {
  const feesPaise = paidPaise + collectedPaise - refundPaise + (isCompleted ? couponPaise : 0)
  const earnedPaise = feesPaise - commissionPaise
  return { feesPaise, commissionPaise, earnedPaise, collectedPaise, balancePaise: earnedPaise - collectedPaise }
}

/* ---------- Coupons ---------- */

type Coupon = {
  placeId: string | null; usedFor: string; discountType: string; percentBps: number; flatPaise: number; maxDiscountPaise: number; minOrderPaise: number
  isFirstOrderOnly: boolean; usageLimit: number | null; perUserLimit: number | null; startsAt: Date | null; endsAt: Date | null; isActive: boolean
}
type Use = {
  placeId: string; usedFor: 'doctor' | 'care'; amountPaise: number
  /** Appointments of this customer that were not cancelled, those of them with this coupon, and those of everybody with it. */
  previousOrders: number; timesUsed: number; everyUse: number
}

/** The discount in whole rupees, or why there is none, in words for the customer. */
export function judgeCoupon(coupon: Coupon | null, use: Use, now = new Date()): { discountPaise: number; message: string } {
  const no = (message: string) => ({ discountPaise: 0, message })
  if (!coupon) return no('This coupon code does not exist.')
  if (coupon.endsAt && coupon.endsAt <= now) return no('This coupon has expired.')
  if (!coupon.isActive || (coupon.startsAt && coupon.startsAt > now)) return no('This coupon is not active now.')
  if (coupon.placeId && coupon.placeId !== use.placeId) return no('This coupon is not valid at this clinic.')
  if (coupon.usedFor !== 'all' && coupon.usedFor !== use.usedFor) {
    return no(coupon.usedFor === 'doctor' ? 'This coupon is only for doctors.' : 'This coupon is only for care at home and check-ups.')
  }
  if (coupon.isFirstOrderOnly && use.previousOrders > 0) return no('This coupon is only for your first booking.')
  if (use.amountPaise < coupon.minOrderPaise) return no(`This coupon needs at least ₹${coupon.minOrderPaise / 100}.`)
  if (coupon.perUserLimit !== null && use.timesUsed >= coupon.perUserLimit) return no('You have already used this coupon.')
  if (coupon.usageLimit !== null && use.everyUse >= coupon.usageLimit) return no('This coupon has been used up.')
  const off = coupon.discountType === 'percent' ? shareOf(use.amountPaise, coupon.percentBps) : coupon.flatPaise
  const capped = coupon.discountType === 'percent' && coupon.maxDiscountPaise ? Math.min(off, coupon.maxDiscountPaise) : off
  const discountPaise = Math.floor(Math.min(capped, use.amountPaise) / 100) * 100
  return discountPaise ? { discountPaise, message: '' } : no('This coupon gives no discount here.')
}

/* ---------- Payout requests ---------- */

/** What a request must be just before an admin answers it. */
export const withdrawalBefore = (to: 'approved' | 'rejected' | 'paid') =>
  to === 'approved' ? ['requested'] : to === 'paid' ? ['approved'] : ['requested', 'approved']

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

/** What the patient wrote: while the clinic has the appointment, and as long after it as a chat. */
export const clinicReadsIntake = (status: string, endAt: Date, now = new Date()) =>
  ['requested', 'confirmed', 'arrived', 'completed'].includes(status) && now.getTime() < endAt.getTime() + CLINIC_READS_DAYS * 24 * HOUR

const CHANGE_HOURS = 24
/** Why a prescription cannot be written or changed now, or null. The patient acts on it, so it does not change later. */
export function prescriptionBlocked({ status, hasDoctor, endAt, writtenAt }: { status: string; hasDoctor: boolean; endAt: Date; writtenAt: Date | undefined }, now = new Date()) {
  if (!hasDoctor) return 'Only a doctor writes a prescription.'
  if (status !== 'arrived' && status !== 'completed') return 'You can write it once the patient has arrived.'
  if (writtenAt) return now.getTime() < writtenAt.getTime() + CHANGE_HOURS * HOUR ? null : `A prescription can be changed for ${CHANGE_HOURS} hours.`
  return now.getTime() < endAt.getTime() + CLINIC_READS_DAYS * 24 * HOUR ? null : `A prescription can be written until ${CLINIC_READS_DAYS} days after the visit.`
}

export function canWriteChat(status: string, times: { startAt: Date; endAt: Date }, now = new Date()) {
  const { from, until } = callWindow(times)
  return ['confirmed', 'arrived'].includes(status) && now >= from && now < until
}
