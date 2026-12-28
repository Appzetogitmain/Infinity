import { DINING_DAYS, type DiningState } from '@contracts/food/dining'
import type { Holidays, OpeningHours } from '@contracts/food'
import { share } from './bill'
import { indianDay } from './withdrawals'

/** The rules of booking a table and paying its bill. Nothing here reads the database. */

const MINUTE = 60_000
const DAY = 86_400_000
/** How long a table is kept for one booking. */
export const TABLE_MINUTES = 120
/** A table is booked at least this long ahead. */
const AHEAD_MINUTES = 30

export const tableFlow = {
  initial: 'confirmed',
  transitions: {
    // Only bookings made before 28 December 2026, when the restaurant had to accept them. Everyone sees them as confirmed.
    requested: ['billed', 'no_show', 'cancelled_by_customer', 'cancelled_by_restaurant'],
    confirmed: ['billed', 'no_show', 'cancelled_by_customer', 'cancelled_by_restaurant'],
    // Only while the bill is not paid: the service checks that.
    billed: ['cancelled_by_restaurant'],
    cancelled_by_customer: [],
    cancelled_by_restaurant: [],
    no_show: [],
  },
} as const satisfies { initial: DiningState; transitions: Record<DiningState | 'requested', readonly DiningState[]> }

/** These bookings hold their seats. */
export const seatedStates = ['requested', 'confirmed', 'billed']

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' })

/** The restaurant is shut all day, by its week or by a holiday. */
export function isShut(date: string, { openingHours, holidays }: { openingHours: unknown; holidays: unknown }) {
  const holiday = (holidays as Holidays).find((day) => day.date === date)
  if (holiday) return holiday.slots.length === 0
  const week = openingHours as OpeningHours
  return Object.keys(week).length > 0 && !week[weekdayOf(date) as keyof OpeningHours]?.length
}

/** The date can be booked: today or one of the days after it. */
export function isBookableDate(date: string, now: number) {
  return date >= indianDay(now) && date <= indianDay(now + (DINING_DAYS - 1) * DAY)
}

type Place = { openTime: string; closeTime: string; restaurant: { openingHours: unknown; holidays: unknown } }
const inIndia = (at: number, style: Intl.DateTimeFormatOptions, locale: string) =>
  new Date(at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata', ...style })
/** "19:30" */
export const indianTime = (at: number) => inIndia(at, {}, 'en-GB')
/** "7:30 PM". Noon and midnight are named, because 12:00 AM and PM are easy to mix up. */
const spoken = (at: number) =>
  inIndia(at, { hour: 'numeric', hour12: true }, 'en-IN').toUpperCase() + ({ '12:00': ' (noon)', '00:00': ' (midnight)' }[indianTime(at)] ?? '')

/** The moment of a time on an Indian date, or why no table can start then. Before the opening it is meant for after midnight. */
export function tableAt(date: string, time: string, { openTime, closeTime, restaurant }: Place, now: number): { at: number } | { problem: string } {
  if (!isBookableDate(date, now)) return { problem: `Choose a day from today up to ${DINING_DAYS - 1} days ahead.` }
  if (!openTime || !closeTime || isShut(date, restaurant)) return { problem: 'The restaurant is closed on this day. Please choose another day.' }
  const open = minutesOf(openTime)
  const last = minutesOf(closeTime) + (minutesOf(closeTime) <= open ? 24 * 60 : 0)
  const minutes = minutesOf(time) + (minutesOf(time) < open ? 24 * 60 : 0)
  const midnight = Date.parse(`${date}T00:00:00+05:30`)
  const momentOf = (minute: number) => midnight + minute * MINUTE
  if (minutes > last) return { problem: `Choose a time from ${spoken(momentOf(open))} to ${spoken(momentOf(last))}.` }
  if (momentOf(minutes) - now < AHEAD_MINUTES * MINUTE) return { problem: `Choose a time at least ${AHEAD_MINUTES} minutes from now.` }
  return { at: momentOf(minutes) }
}

type Taken = { startsAt: Date; guests: number }
/**
 * Seats left for a table that starts at `at`.
 * ponytail: adds up every booking that touches these two hours, also two that follow each other, so it can refuse a little
 * early but never books too many. Count minute by minute if restaurants fill up.
 */
export const seatsLeft = (seats: number, taken: Taken[], at: number) =>
  seats - taken.filter((other) => Math.abs(other.startsAt.getTime() - at) < TABLE_MINUTES * MINUTE).reduce((sum, { guests }) => sum + guests, 0)

/** The bookings that can share time with a table at this moment. */
export const near = (at: number) => ({ gt: new Date(at - TABLE_MINUTES * MINUTE), lt: new Date(at + TABLE_MINUTES * MINUTE) })

export function billOf(foodPaise: number, gstBps: number) {
  const gstPaise = share(foodPaise, gstBps)
  return { foodPaise, gstBps, gstPaise, totalPaise: foodPaise + gstPaise }
}

/** The commission is on the total bill, with the tax. */
export function splitOf(totalPaise: number, commissionBps: number) {
  const commissionPaise = share(totalPaise, commissionBps)
  return { commissionPaise, restaurantPaise: totalPaise - commissionPaise }
}

export const numberOf = (number: number) => `DIN-${String(number).padStart(4, '0')}`
