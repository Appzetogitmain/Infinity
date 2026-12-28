import type { BookingState } from '@contracts/pet-care'
import { NO_PHOTOS_BACK_BPS, type ShootStage } from '@contracts/pet-care/photography'
import { dayOf } from './days'
import { heldOf, paymentStatusOf } from './money'
import type { Actor } from './pet-care.flow'

/** Stages, money and deadlines of a photo session. Nothing here reads the database, so it is tested without one. */

const HOUR = 3_600_000

type Money = { pricePaise: number; advancePaise: number; extraPaise: number; lateOffPaise: number; paidOnlinePaise: number; refundPaise: number }
type Dates = { arrivedAt: Date | null; shotAt: Date | null; previewsAt: Date | null; chosenAt: Date | null; deliveredAt: Date | null; filesDeletedAt: Date | null }
type Late = { pricePaise: number; lateBps: number; maxLateBps: number; lateDays: number; deliverBy: Date | null; deliveredAt: Date | null }

/**
 * Who may do what. An order stays at "checked_in" from the arrival until the photos are delivered, because only from there it can still be
 * cancelled when they never come. Delivering takes it through "in_service" to "completed".
 */
const moves: Record<Actor, Partial<Record<BookingState, readonly BookingState[]>>> = {
  customer: { requested: ['cancelled'], confirmed: ['cancelled'], checked_in: ['cancelled', 'refused'] },
  partner: { requested: ['confirmed', 'declined'], confirmed: ['checked_in', 'no_show', 'cancelled'], checked_in: ['in_service', 'refused', 'cancelled'] },
  admin: { requested: ['cancelled'], confirmed: ['cancelled'], checked_in: ['cancelled'] },
  system: { requested: ['declined'], confirmed: ['cancelled'], in_service: ['completed'] },
}
export const mayMove = (actor: Actor, from: BookingState, to: BookingState) => moves[actor][from]?.includes(to) ?? false

/** Ended without photos. */
export const isOver = (status: BookingState) => ['declined', 'refused', 'no_show', 'cancelled'].includes(status)
/** Everyone has said yes and the pet is not there yet, for the first or the second time. */
export const isWaiting = (status: BookingState, { arrivedAt }: Pick<Dates, 'arrivedAt'>) => (status === 'confirmed' || status === 'checked_in') && !arrivedAt

const paidOf = ({ paidOnlinePaise, refundPaise }: Pick<Money, 'paidOnlinePaise' | 'refundPaise'>) => heldOf({ paidOnlinePaise, paidCashPaise: 0, refundPaise })

/** First the advance. The rest is asked for when the photos are chosen, because only then the extra ones are known. */
export function shootBill(status: BookingState, row: Money & Dates) {
  const totalPaise = row.pricePaise + row.extraPaise - row.lateOffPaise
  // Nobody pays for photos that are gone.
  const asked = isOver(status) || status === 'requested' || row.filesDeletedAt ? 0 : row.chosenAt ? totalPaise : row.advancePaise
  return {
    totalPaise, duePaise: Math.max(0, asked - paidOf(row)),
    paymentStatus: paymentStatusOf(totalPaise, { paidOnlinePaise: row.paidOnlinePaise, paidCashPaise: 0, refundPaise: row.refundPaise }, isOver(status)),
  }
}

export function stageOf(status: BookingState, row: Money & Dates): ShootStage {
  if (isOver(status)) return 'over'
  if (status === 'requested') return 'asked'
  if (row.deliveredAt) return 'delivered'
  if (isWaiting(status, row)) return shootBill(status, row).duePaise ? 'to_pay' : 'booked'
  if (!row.shotAt) return 'shooting'
  if (!row.previewsAt) return 'previews'
  return row.chosenAt ? 'editing' : 'choosing'
}

/** Each day after the last one counts from its start. The time in which the owner chooses never counts: there is no last day then. */
export function lateDaysOf({ lateDays, deliverBy, deliveredAt }: Pick<Late, 'lateDays' | 'deliverBy' | 'deliveredAt'>, day: string) {
  if (deliveredAt || !deliverBy) return lateDays
  return lateDays + Math.max(0, Math.round((Date.parse(day) - Date.parse(dayOf(deliverBy)!)) / 86_400_000))
}
const part = (paise: number, bps: number) => Math.floor((paise * bps) / 10_000)
export const lateOffOf = ({ pricePaise, lateBps, maxLateBps }: Pick<Late, 'pricePaise' | 'lateBps' | 'maxLateBps'>, days: number) =>
  Math.min(part(pricePaise, lateBps * days), part(pricePaise, maxLateBps), pricePaise)

/** The pet did not take part: this part of the price, and never more than was paid. */
export const noPhotosBack = (row: Money) => Math.min(paidOf(row), part(row.pricePaise, NO_PHOTOS_BACK_BPS))
/** The owner did not come. */
export const lessAdvance = (row: Money) => Math.max(0, paidOf(row) - row.advancePaise)

type Cancel = { by: 'customer' | 'partner' | 'admin'; now: Date; day: string; freeCancelHours: number; keepFee?: boolean }
export function shootRefund(row: Money & Late & { startsAt: Date; isRepeat: boolean; cancelRule: string }, { by, now, day, freeCancelHours, keepFee = false }: Cancel) {
  const paid = paidOf(row)
  // What late photos already cost the photographer goes back also when our team keeps the advance for them.
  if (by === 'admin' && keepFee) return Math.min(paid, lessAdvance(row) + lateOffOf(row, lateDaysOf(row, day)))
  if (by !== 'customer') return paid
  const isLate = row.cancelRule === 'fee' || (row.cancelRule === 'normal' && row.startsAt.getTime() - now.getTime() < freeCancelHours * HOUR)
  if (isLate) return lessAdvance(row)
  // The photographer was there once already.
  return row.isRepeat ? noPhotosBack(row) : paid
}
/** After a new date by the owner. Moving it late and then cancelling must not be a way around the fee. */
export const ruleAfterMove = (row: { cancelRule: string; startsAt: Date }, by: 'customer' | 'partner', now: Date, freeCancelHours: number) =>
  by === 'partner' ? 'free' : row.cancelRule === 'fee' || (row.cancelRule === 'normal' && row.startsAt.getTime() - now.getTime() < freeCancelHours * HOUR) ? 'fee' : 'normal'
