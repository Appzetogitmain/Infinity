import { CHECK_IN_BEFORE_MINUTES, FREE_CANCEL_HOURS, LATE_ENTRY_MINUTES } from '@contracts/fitness'

/** The sums and rules of Fitness. Nothing here reads the database, so it is tested without one. */

export const MINUTE = 60_000
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR

/* ---------- Days: "2026-12-24" is a day in India, and a date column is that day at 0:00 UTC ---------- */

export const dayIn = (at: Date) => at.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
export const toDate = (day: string) => new Date(`${day}T00:00:00Z`)
export const fromDate = (date: Date) => date.toISOString().slice(0, 10)
/** The moment a day begins in India. */
export const startOfDay = (day: string) => new Date(`${day}T00:00:00+05:30`)
export const addDays = (day: string, count: number) => fromDate(new Date(toDate(day).getTime() + count * DAY))
/** Both days counted in. 0 when the last is before the first. */
export const daysFrom = (first: string, last: string) => Math.max(0, Math.round((toDate(last).getTime() - toDate(first).getTime()) / DAY) + 1)

/** The same day some months later. 31 January and one month is the last day of February. */
export function addMonths(day: string, months: number) {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number)
  const last = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate()
  return fromDate(new Date(Date.UTC(year, month - 1 + months, Math.min(date, last))))
}
/** The last valid day: one month from 5 January is until 4 February. */
export const lastDay = (startDay: string, months: number) => addDays(addMonths(startDay, months), -1)

/* ---------- Money ---------- */

export const share = (paise: number, bps: number) => Math.round((paise * bps) / 10_000)

/** A membership pays for the customer's own place, never for guests. */
export const bookingTotal = (pricePaise: number, places: number, isCovered: boolean) => pricePaise * (places - (isCovered ? 1 : 0))

/** All of it until 4 hours before, then nothing: the partner kept the place free. */
export const bookingRefund = (paidPaise: number, startsAt: Date, now: Date) =>
  now.getTime() <= startsAt.getTime() - FREE_CANCEL_HOURS * HOUR ? paidPaise : 0

type Term = { startDay: string; endDay: string; frozenDays: number; freezeFrom: string | null; freezeTo: string | null }
type Sold = Term & { totalPaise: number; joiningFeePaise: number; months: number }

const later = (a: string, b: string) => (a > b ? a : b)

/** Days it can still be used after today, without the days it will be frozen. */
export function unusedDays({ startDay, endDay, freezeFrom, freezeTo }: Term, today: string) {
  const from = later(startDay, addDays(today, 1))
  const frozen = freezeFrom && freezeTo ? daysFrom(later(freezeFrom, from), freezeTo) : 0
  return Math.max(0, daysFrom(from, endDay) - frozen)
}

/** Everything before the first day. After it the unused days when that is allowed, without the joining fee. */
export function membershipRefund(sold: Sold, today: string, givesUnused: boolean) {
  if (today < sold.startDay) return sold.totalPaise
  if (!givesUnused) return 0
  const valid = daysFrom(sold.startDay, sold.endDay) - sold.frozenDays
  return valid > 0 ? Math.floor(((sold.totalPaise - sold.joiningFeePaise) * Math.min(valid, unusedDays(sold, today))) / valid) : 0
}

/**
 * What the venue has earned so far: the joining fee on the first day and one month's share each time a month is over.
 * So there is money to give back when a venue closes. Frozen days move the months.
 */
export function membershipEarned({ totalPaise, joiningFeePaise, months, startDay, frozenDays }: Sold, today: string) {
  if (today < startDay) return 0
  let done = 0
  while (done < months && addDays(addMonths(startDay, done + 1), frozenDays) <= today) done++
  return joiningFeePaise + Math.floor(((totalPaise - joiningFeePaise) * done) / months)
}

/* ---------- The door ---------- */

const covers = (from: string | null, to: string | null, day: string) => from !== null && to !== null && day >= from && day <= to

export const isFrozenOn = ({ freezeFrom, freezeTo }: Pick<Term, 'freezeFrom' | 'freezeTo'>, day: string) => covers(freezeFrom, freezeTo, day)

/** Why a membership does not count on this day. Empty when it does. */
export function membershipProblem(term: Term, day: string) {
  if (day < term.startDay) return `This membership starts on ${term.startDay}.`
  if (day > term.endDay) return 'This membership has ended.'
  return isFrozenOn(term, day) ? 'This membership is frozen.' : ''
}

/** Why the venue cannot write down yet that someone did not come. Empty when it can. */
export function missedProblem({ kind, startsAt }: { kind: string; startsAt: Date }, now: Date) {
  if (kind !== 'class') return 'A day pass can be used until the end of its day.'
  return now.getTime() > startsAt.getTime() + LATE_ENTRY_MINUTES * MINUTE ? '' : `Wait until ${LATE_ENTRY_MINUTES} minutes after the start.`
}

/** Why nobody can come in with this booking now. Empty when they can. */
export function entryProblem({ kind, startsAt, endsAt }: { kind: string; startsAt: Date; endsAt: Date }, now: Date) {
  const at = now.getTime()
  if (kind === 'day_pass') {
    if (at < startsAt.getTime()) return `This day pass is for ${dayIn(startsAt)}.`
    return at < endsAt.getTime() ? '' : 'This day pass was for another day.'
  }
  if (at < startsAt.getTime() - CHECK_IN_BEFORE_MINUTES * MINUTE) return `Entry opens ${CHECK_IN_BEFORE_MINUTES} minutes before the class.`
  return at <= startsAt.getTime() + LATE_ENTRY_MINUTES * MINUTE ? '' : 'Entry to this class is closed.'
}
