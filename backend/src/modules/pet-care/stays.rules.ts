import type { Vaccine } from '@contracts/pet-care'
import { WEEK } from '@contracts/pet-care/stays'
import { addDays, momentOf, plusMinutes, today } from './days'

/** The rules of a stay that need no database. Days are days in India. */

const DAY = 86_400_000
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY)

/** In boarding the nights, in daycare the one day. */
export const nightsOf = (firstDay: string, lastDay: string) => Math.max(1, daysBetween(firstDay, lastDay))
/** The first day on which the place is free again. */
export const freeFrom = (firstDay: string, lastDay: string) => addDays(firstDay, nightsOf(firstDay, lastDay))

type Nights = { firstDay: string; lastDay: string; isHere: boolean }

/** Free places in the fullest night. A pet that is still there after its last day keeps its place tonight. */
export function freeSpaces(count: number, stays: readonly Nights[], { firstDay, lastDay }: Omit<Nights, 'isHere'>, day = today()) {
  const tomorrow = addDays(day, 1)
  const ends = stays.map((stay) => ({ ...stay, lastDay: stay.isHere && stay.lastDay < tomorrow ? tomorrow : stay.lastDay }))
  let free = count
  for (let night = firstDay; night < lastDay; night = addDays(night, 1)) {
    free = Math.min(free, count - ends.filter((stay) => stay.firstDay <= night && night < stay.lastDay).length)
  }
  return Math.max(0, free)
}

/** Needed vaccines without a dose that is valid in the last night. */
export function missingVaccines(given: readonly { vaccine: string; validUntil: string | null }[], needed: readonly Vaccine[], lastDay: string) {
  const lastNight = addDays(lastDay, -1)
  return needed.filter((one) => !given.some(({ vaccine, validUntil }) => vaccine === one && validUntil !== null && validUntil >= lastNight))
}

/** Nights to be paid by this day. A stay of more than a week is paid week by week, each at its start. */
export const nightsToPay = (nights: number, firstDay: string, day: string) =>
  Math.min(nights, WEEK * (Math.floor(Math.max(0, daysBetween(firstDay, day)) / WEEK) + 1))

type Pickup = { lastDay: string; closesAt: string; graceMinutes: number; lateFeePaise: number; nightPaise: number; now: Date }
/** What a late pickup costs: the fee on the same day, and each further night when it is another day. */
export function lateCharge({ lastDay, closesAt, graceMinutes, lateFeePaise, nightPaise, now }: Pickup) {
  if (now <= plusMinutes(momentOf(lastDay, closesAt), graceMinutes)) return null
  const nights = daysBetween(lastDay, today(now))
  if (nights > 0) return { name: nights === 1 ? '1 more night' : `${nights} more nights`, amountPaise: nights * nightPaise }
  return lateFeePaise ? { name: 'Late pickup', amountPaise: lateFeePaise } : null
}

type Cancel = { by: 'customer' | 'partner' | 'admin' | 'system'; paidPaise: number; nightPaise: number; firstDay: string; day: string; freeDays: number; keepFee?: boolean }
/** The owner loses one night, only by cancelling late. When someone else cancels, everything goes back. */
export function stayRefund({ by, paidPaise, nightPaise, firstDay, day, freeDays, keepFee = false }: Cancel) {
  const isLate = daysBetween(day, firstDay) < freeDays
  const losesNight = by === 'customer' ? isLate : by === 'admin' && keepFee
  return losesNight ? Math.max(0, paidPaise - nightPaise) : paidPaise
}

type Ended = {
  providerId: string; order: { status: string }; lines: readonly { kind: string; status: string; amountPaise: number }[]
  paidOnlinePaise: number; refundPaise: number; commissionBps: number
}
/**
 * What a finished stay counts for the partner. The nights are paid to them also when the owner left a week unpaid.
 * What they laid out for the vet comes back without commission, as far as the owner paid it.
 */
export function stayEarned({ providerId, order, lines, paidOnlinePaise, refundPaise, commissionBps }: Ended) {
  const sum = (isVet: boolean) => lines.reduce((total, { kind, status, amountPaise }) => total + (status === 'approved' && (kind === 'vet') === isVet ? amountPaise : 0), 0)
  const nightsPaise = lines.reduce((total, { kind, amountPaise }) => total + (kind === 'night' ? amountPaise : 0), 0)
  const earnedPaise = order.status === 'completed' ? Math.max(paidOnlinePaise - refundPaise, nightsPaise) : paidOnlinePaise - refundPaise
  const laidOutPaise = order.status === 'completed' ? Math.min(sum(true), Math.max(0, earnedPaise - sum(false))) : 0
  return { providerId, paidOnlinePaise: earnedPaise, paidCashPaise: 0, refundPaise: 0, commissionBps, laidOutPaise }
}

/** The hour of the day in India, 0 to 23. */
const hourOf = (now: Date) => new Date(now.getTime() + 330 * 60_000).getUTCHours()
/** The day of the check-in has the handover instead. */
export const isUpdateMissing = (checkedInAt: Date | null, updateDays: readonly string[], hour: number, now: Date) =>
  checkedInAt !== null && today(checkedInAt) < today(now) && hourOf(now) >= hour && !updateDays.includes(today(now))
