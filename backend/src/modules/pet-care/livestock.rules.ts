import type { Herd, TreatmentInput } from '@contracts/pet-care/livestock'
import { dayPartHours, type DayPart } from '@contracts/pet-care/livestock'
import { addDays, momentOf, plusMinutes, today } from './days'
import { cancelRefund, refundWithoutService } from './money'

/** Prices, times and waiting periods of farm visits. Nothing here reads the database. */

/** Village roads are longer than a straight line, and slow. */
const ROAD_FACTOR = 1.3
const RURAL_KMH = 30
const STEP = 15
/** The vet did not come: from then on the owner loses nothing by cancelling. Long, because a vet without network can be there and only say so in the evening. */
const MISSED_MINUTES = 12 * 60
/** More than ₹10 lakh for one visit is a typing mistake. */
export const MAX_TOTAL = 100_000_000

/** About how long the vet drives, in steps of 5 minutes. */
export const travelMinutes = (meters: number) => Math.max(5, Math.ceil(((meters * ROAD_FACTOR) / 1000 / RURAL_KMH) * 12) * 5)

type Prices = { visitFeePaise: number; perAnimalPaise: number; travelPerKmPaise: number; freeKm: number }
/** Each started km after the free ones is paid. */
export function farmPrice({ visitFeePaise, perAnimalPaise, travelPerKmPaise, freeKm }: Prices, { count }: Pick<Herd, 'count'>, meters: number) {
  const animalsPaise = perAnimalPaise * count
  const travelPaise = Math.max(0, Math.ceil(meters / 1000) - freeKm) * travelPerKmPaise
  return { visitFeePaise, animalsPaise, travelPaise, totalPaise: visitFeePaise + animalsPaise + travelPaise }
}

type Wish = { day: string; part: DayPart } | null
/** A time the vet can offer with one tap: the wished part of the day, or as soon as the drive allows. */
export function suggestedStart(wish: Wish, minutes: number, now: Date) {
  const soon = new Date(Math.ceil(plusMinutes(now, minutes + STEP).getTime() / (STEP * 60_000)) * STEP * 60_000)
  const from = wish && momentOf(wish.day, dayPartHours[wish.part][0])
  return from && from > soon ? from : soon
}

export type FarmMoney = { startsAt: Date | null; checkedInAt: Date | null; visitFeePaise: number; travelPaise: number; heldPaise: number }
const wasMissed = ({ startsAt, checkedInAt }: Pick<FarmMoney, 'startsAt' | 'checkedInAt'>, now: Date) =>
  startsAt !== null && checkedInAt === null && now > plusMinutes(startsAt, MISSED_MINUTES)

/** An owner who cancels late loses the travel fee, unless the vet did not come. When the vet cancels, everything goes back. */
export function farmCancelRefund({ startsAt, checkedInAt, travelPaise, heldPaise }: FarmMoney, by: 'customer' | 'partner' | 'admin', now: Date, freeCancelHours: number, keepFee = false) {
  if (!startsAt || (by === 'customer' && wasMissed({ checkedInAt, startsAt }, now))) return heldPaise
  return cancelRefund({ by, paidPaise: heldPaise, visitFeePaise: travelPaise, startsAt, now, freeCancelHours, keepFee })
}
/** The vet made the way, but nothing could be done: nobody was there, or it was not safe. */
export const madeTheWayRefund = ({ visitFeePaise, travelPaise, heldPaise }: Pick<FarmMoney, 'visitFeePaise' | 'travelPaise' | 'heldPaise'>) =>
  refundWithoutService(heldPaise, visitFeePaise + travelPaise)

/** The clock of a phone can be wrong. A time is never after now, and never before what came first. */
export const between = (at: string, first: Date, now: Date) => new Date(Math.max(first.getTime(), Math.min(new Date(at).getTime(), now.getTime())))

/** The last days on which nothing may be sold. They count from the last dose. */
export function waitingUntil(medicine: TreatmentInput['medicine'], madeAt: Date) {
  const { milkDays = 0, meatDays = 0 } = medicine?.waiting ?? {}
  const lastDose = addDays(today(madeAt), (medicine?.courseDays ?? 1) - 1)
  return { milkUntil: milkDays ? addDays(lastDose, milkDays) : null, meatUntil: meatDays ? addDays(lastDose, meatDays) : null }
}
/** "2027-01-05" is before "2027-01-06" as a text too. */
export const latestDay = (days: readonly (string | null)[]) => days.reduce((last, day) => (day && (!last || day > last) ? day : last), null)
