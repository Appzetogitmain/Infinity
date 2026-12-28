import type { Size, WalkState } from '@contracts/pet-care'
import type { PetCareSettings } from '@contracts/pet-care/admin'
import { isCrateBigEnough } from '@contracts/pet-care/transport'
import { metersBetween, type Point } from '@/core/location/geo'
import type { PetTrip, PetVehicle } from '@/generated/prisma/client'
import { plusMinutes } from './days'

/** The rules of a trip that need no database. */

type At = Point & { at: Date }
const MINUTE = 60_000
const minutesBetween = (from: Date, to: Date) => Math.floor((to.getTime() - from.getTime()) / MINUTE)

/** Roads are longer than a straight line. */
const ROAD_FACTOR = 1.3
export const roadMeters = (from: Point, to: Point) => Math.round(metersBetween(from, to) * ROAD_FACTOR)
/** 25 km in an hour in the city, and 45 on the road after the first 30 km. */
export const driveMinutes = (meters: number) => Math.max(1, Math.ceil((Math.min(meters, 30_000) / 25_000 + Math.max(0, meters - 30_000) / 45_000) * 60))

/** Transport is offered as soon as one of the two prices is there. */
export const isOffered = ({ basePaise, perKmPaise }: PetCareSettings['transport']) => basePaise > 0 || perKmPaise > 0
export function fareOf({ basePaise, perKmPaise, cratePaise }: PetCareSettings['transport'], meters: number, isOwnCarrier: boolean) {
  const kmPaise = Math.round((meters * perKmPaise) / 1000)
  return { basePaise, kmPaise, cratePaise: isOwnCarrier ? 0 : cratePaise, backFeePaise: kmPaise }
}

/** Waiting is paid in steps of this length, each only when it is full. */
const WAIT_STEP = 15
/** Nobody waits, and nobody pays, longer than this at the pickup. */
export const PICKUP_WAIT = 60
type Wait = { since: Date; until: Date; freeMinutes: number; stepPaise: number; mostMinutes: number }
export const waitFee = ({ since, until, freeMinutes, stepPaise, mostMinutes }: Wait) =>
  Math.floor(Math.max(0, Math.min(minutesBetween(since, until), mostMinutes) - freeMinutes) / WAIT_STEP) * stepPaise

type Row = PetTrip
/** An early driver waits for free until the time that was agreed. */
export const pickupSince = ({ pickupArrivedAt, startsAt }: Row) => (pickupArrivedAt && pickupArrivedAt < startsAt ? startsAt : pickupArrivedAt)
/** The time the owner agreed to. The second contact gets the same time again to come. */
export const agreedWait = ({ waitMinutes, absentPlan }: Row) => waitMinutes * (absentPlan === 'contact' ? 2 : 1)
export const pickupWait = (row: Row, until: Date) => {
  const since = pickupSince(row)
  return since ? waitFee({ since, until, freeMinutes: row.freeWaitMinutes, stepPaise: row.waitRatePaise, mostMinutes: PICKUP_WAIT }) : 0
}
export const dropWait = (row: Row, until: Date) =>
  row.dropArrivedAt ? waitFee({ since: row.dropArrivedAt, until, freeMinutes: row.freeWaitMinutes, stepPaise: row.waitRatePaise, mostMinutes: agreedWait(row) }) : 0

export const totalOf = ({ basePaise, kmPaise, cratePaise, pickupWaitPaise, dropWaitPaise, backPaise }: Row) =>
  basePaise + kmPaise + cratePaise + pickupWaitPaise + dropWaitPaise + backPaise

/** A planned trip stays open until an hour before. One that is soon is looked for at least as long as any other. */
export const searchEnd = (startsAt: Date, searchMinutes: number, now: Date) =>
  new Date(Math.max(plusMinutes(now, searchMinutes).getTime(), plusMinutes(startsAt, -60).getTime()))

/** Time to load, to wait a little and to drive home, before the vehicle is free again. */
const AFTER_MINUTES = 45
export const endOf = (startsAt: Date, minutes: number) => plusMinutes(startsAt, minutes + AFTER_MINUTES)

const isOnBoard = (status: WalkState) => ['pet_received', 'in_progress', 'incident'].includes(status)
/** Two trips of one vehicle never overlap. One that takes longer than planned holds it for another half hour. */
export function overlaps(a: { startsAt: Date; endsAt: Date }, b: { startsAt: Date; endsAt: Date; status: WalkState }, now: Date) {
  const end = isOnBoard(b.status) ? new Date(Math.max(b.endsAt.getTime(), plusMinutes(now, 30).getTime())) : b.endsAt
  return a.startsAt < end && b.startsAt < a.endsAt
}

type Vehicle = Pick<PetVehicle, 'cratesSmall' | 'cratesMedium' | 'cratesLarge' | 'cratesGiant'>
export const cratesOf = ({ cratesSmall, cratesMedium, cratesLarge, cratesGiant }: Vehicle): Record<Size, number> =>
  ({ small: cratesSmall, medium: cratesMedium, large: cratesLarge, giant: cratesGiant })
/** Our crate has to be there in that size. For a carrier of the owner, the room of a crate as big or bigger is enough. */
export const carries = (vehicle: Vehicle, size: Size, isOwnCarrier: boolean) =>
  Object.entries(cratesOf(vehicle)).some(([one, count]) => count > 0 && (isOwnCarrier ? isCrateBigEnough(one as Size, size) : one === size))

const FREE_MINUTES = 5
const LATE_MINUTES = 15
/** A driver who was asked for "now" has to come first. */
const COMING_MINUTES = 60
/** It should have started, or ended, a while ago. */
export function isTripLate(row: Row, status: WalkState, now: Date) {
  if (status === 'assigned' && row.assignedAt) {
    const planned = row.isPlanned ? Math.max(row.startsAt.getTime() + LATE_MINUTES * MINUTE, row.assignedAt.getTime() + LATE_MINUTES * MINUTE) : row.assignedAt.getTime() + COMING_MINUTES * MINUTE
    return now.getTime() > planned
  }
  if (status === 'pet_received' && row.receivedAt) return now > plusMinutes(row.receivedAt, LATE_MINUTES)
  // Twice the time, and some more for breaks, waiting and the way back.
  return isOnBoard(status) && row.startedAt !== null && now > plusMinutes(row.startedAt, row.minutes * 2 + 180)
}

/** Free while no driver has it, right after one took it, long before a planned trip, and when the driver does not come in time. */
export function isFreeToCancel(row: Row, status: WalkState, freeCancelHours: number, now: Date) {
  if (!row.providerId || !row.assignedAt || now <= plusMinutes(row.assignedAt, FREE_MINUTES)) return true
  if (row.isPlanned && row.startsAt.getTime() - now.getTime() > freeCancelHours * 60 * MINUTE) return true
  return !row.pickupArrivedAt && isTripLate(row, status, now)
}
export const cancelRefundOf = (paidPaise: number, feePaise: number, isFree: boolean) => (isFree ? paidPaise : Math.max(0, paidPaise - feePaise))

/** Faster than this is a wrong place from the phone, not a drive: 162 km in an hour. */
const MAX_SPEED = 45
const MIN_STEP = 15
/** The way driven, without the jumps of the phone. */
export function drivenMeters(points: readonly At[]) {
  let meters = 0
  let last = points[0]
  for (const point of points.slice(1)) {
    if (!last) break
    const step = metersBetween(last, point)
    const seconds = (point.at.getTime() - last.at.getTime()) / 1000
    if (step < MIN_STEP || step > MAX_SPEED * seconds) continue
    meters += step
    last = point
  }
  return Math.round(meters)
}

type Ended = { providerId: string | null; paidOnlinePaise: number; paidCashPaise: number; refundPaise: number; commissionBps: number; handovers: readonly { cashPaise: number }[] }
/**
 * Who brings the trip to its end earns it. Cash that an earlier driver took is with that driver, so for this one it counts as
 * money that we hold.
 */
export function tripEarned({ providerId, paidOnlinePaise, paidCashPaise, refundPaise, commissionBps, handovers }: Ended) {
  const earlier = handovers.reduce((sum, { cashPaise }) => sum + cashPaise, 0)
  return { providerId, paidOnlinePaise: paidOnlinePaise + earlier, paidCashPaise: paidCashPaise - earlier, refundPaise, commissionBps }
}
/** The earlier driver owes us the cash, because someone else earned it. */
export const cashOwed = (providerId: string, cashPaise: number) => ({ providerId, paidOnlinePaise: -cashPaise, paidCashPaise: cashPaise, refundPaise: 0, commissionBps: 0 })
