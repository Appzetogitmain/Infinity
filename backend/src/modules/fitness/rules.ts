import { CHECK_IN_BEFORE_MINUTES, FREE_CANCEL_HOURS, isSlot, LATE_ENTRY_MINUTES, type PlanRules } from '@contracts/fitness'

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

/**
 * All of it until 4 hours before, then nothing: the partner kept the place free.
 * With another trainer than the one that was booked, all of it until the class starts.
 */
export const bookingRefund = (paidPaise: number, startsAt: Date, now: Date, hasNewTrainer = false) =>
  now.getTime() <= startsAt.getTime() - (hasNewTrainer ? 0 : FREE_CANCEL_HOURS * HOUR) ? paidPaise : 0

/** Both days are counted in. */
export type Days = { from: string; to: string }
type Term = {
  startDay: string
  endDay: string
  /** Days it was or will be frozen while the venue is open. */
  frozenDays: number
  freezeFrom: string | null
  freezeTo: string | null
  /** Days the venue is closed from the first to the last day. */
  closedDays?: number
  closed?: Days[]
}
type Sold = Term & { totalPaise: number; joiningFeePaise: number; months: number }

const later = (a: string, b: string) => (a > b ? a : b)

/** The days from one to another that are in none of the ranges. */
export function daysWithout({ from, to }: Days, ranges: Days[]) {
  let count = 0
  for (let day = from; day <= to; day = addDays(day, 1)) if (!ranges.some((range) => day >= range.from && day <= range.to)) count++
  return count
}

/** The last day when each closed day adds one more day. The added days can be closed too. */
export function endWithClosures(startDay: string, lastOpenDay: string, closed: Days[]) {
  let closedDays = 0
  for (;;) {
    const range = { from: startDay, to: addDays(lastOpenDay, closedDays) }
    const found = daysFrom(range.from, range.to) - daysWithout(range, closed)
    if (found === closedDays) return { endDay: range.to, closedDays }
    closedDays = found
  }
}

/** The same membership after the closures changed, its freeze changed by some days, or the one before it ends later. */
export function replan(term: Term, closed: Days[], { shift = 0, freeze = 0 } = {}) {
  const { freezeFrom, freezeTo } = term
  const inFreeze = (ranges: Days[]) => (freezeFrom && freezeTo ? daysWithout({ from: freezeFrom, to: freezeTo }, ranges) : 0)
  // A day that is frozen and closed counts as closed, so it does not use up a freeze day.
  const frozenDays = term.frozenDays + freeze + inFreeze(closed) - inFreeze(term.closed ?? [])
  const startDay = addDays(term.startDay, shift)
  const lastOpenDay = addDays(term.endDay, shift - term.frozenDays - (term.closedDays ?? 0) + frozenDays)
  return { startDay, frozenDays, ...endWithClosures(startDay, lastOpenDay, closed) }
}

/** Days it can still be used after today, without the days it will be frozen or the venue is closed. */
export const unusedDays = ({ startDay, endDay, freezeFrom, freezeTo, closed = [] }: Term, today: string) =>
  daysWithout(
    { from: later(startDay, addDays(today, 1)), to: endDay }, freezeFrom && freezeTo ? [...closed, { from: freezeFrom, to: freezeTo }] : closed
  )

/** Everything before the first day. After it the unused days when that is allowed, without the joining fee. */
export function membershipRefund(sold: Sold, today: string, givesUnused: boolean) {
  if (today < sold.startDay) return sold.totalPaise
  if (!givesUnused) return 0
  const valid = daysFrom(sold.startDay, sold.endDay) - sold.frozenDays - (sold.closedDays ?? 0)
  return valid > 0 ? Math.floor(((sold.totalPaise - sold.joiningFeePaise) * Math.min(valid, unusedDays(sold, today))) / valid) : 0
}

/**
 * What the venue has earned so far: the joining fee on the first day and one month's share each time a month is over.
 * So there is money to give back when a venue closes. Frozen and closed days move the months.
 */
export function membershipEarned({ totalPaise, joiningFeePaise, months, startDay, frozenDays, closedDays = 0 }: Sold, today: string) {
  if (today < startDay) return 0
  let done = 0
  while (done < months && addDays(addMonths(startDay, done + 1), frozenDays + closedDays) <= today) done++
  return joiningFeePaise + Math.floor(((totalPaise - joiningFeePaise) * done) / months)
}

/* ---------- The door ---------- */

const covers = (from: string | null, to: string | null, day: string) => from !== null && to !== null && day >= from && day <= to

export const isFrozenOn = ({ freezeFrom, freezeTo }: Pick<Term, 'freezeFrom' | 'freezeTo'>, day: string) => covers(freezeFrom, freezeTo, day)

/** Why a membership does not count on this day. Empty when it does. */
export function membershipProblem(term: Term, day: string) {
  if (day < term.startDay) return `This membership starts on ${term.startDay}.`
  if (day > term.endDay) return 'This membership has ended.'
  if (term.closed?.some(({ from, to }) => covers(from, to, day))) return 'The venue is closed on this day.'
  return isFrozenOn(term, day) ? 'This membership is frozen.' : ''
}

/** Why the venue cannot write down yet that someone did not come. Empty when it can. */
export function missedProblem({ kind, startsAt }: { kind: string; startsAt: Date }, now: Date) {
  if (kind !== 'class') return 'A day pass can be used until the end of its day.'
  return now.getTime() > startsAt.getTime() + LATE_ENTRY_MINUTES * MINUTE ? '' : `Wait until ${LATE_ENTRY_MINUTES} minutes after the start.`
}

/** Why nobody can come in with this booking now. Empty when they can. */
export function entryProblem({ kind, category = '', startsAt, endsAt }: { kind: string; category?: string | undefined; startsAt: Date; endsAt: Date }, now: Date) {
  const at = now.getTime()
  if (kind === 'day_pass') {
    if (at < startsAt.getTime()) return `This day pass is for ${dayIn(startsAt)}.`
    return at < endsAt.getTime() ? '' : 'This day pass was for another day.'
  }
  if (at < startsAt.getTime() - CHECK_IN_BEFORE_MINUTES * MINUTE) return `Entry opens ${CHECK_IN_BEFORE_MINUTES} minutes before the class.`
  // An hour that is yours alone, or a gym time, can start late.
  if (isSlot(category) || category === 'gym_slot') return at < endsAt.getTime() ? '' : 'This time is over.'
  return at <= startsAt.getTime() + LATE_ENTRY_MINUTES * MINUTE ? '' : 'Entry to this class is closed.'
}

const clockIn = (at: Date) => at.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })

/** Why the plan does not let a member in now. Empty when it does. */
export function visitProblem(rules: PlanRules, visits: { today: number; inAll: number; hasSlot: boolean }, now: Date) {
  const clock = clockIn(now)
  if (rules.accessFrom && (clock < rules.accessFrom || clock >= rules.accessTo)) return `This plan is for ${rules.accessFrom} to ${rules.accessTo}.`
  if (rules.visitsPerDay && visits.today >= rules.visitsPerDay) return rules.visitsPerDay === 1 ? 'Already checked in today. Come again tomorrow.' : `All ${rules.visitsPerDay} visits of today are used. Come again tomorrow.`
  if (rules.totalVisits && visits.inAll >= rules.totalVisits) return `All ${rules.totalVisits} visits of this plan are used.`
  return rules.needsSlot && !visits.hasSlot ? 'This plan needs a booked gym time. Book one first.' : ''
}

/* ---------- Coupons and packages ---------- */

/** Never more than the price. A percentage can have a limit. */
export function discountOf({ percentBps, amountPaise }: { percentBps: number; amountPaise: number }, pricePaise: number) {
  const wanted = percentBps ? Math.min(share(pricePaise, percentBps), amountPaise || Infinity) : amountPaise
  return Math.min(wanted, pricePaise)
}

type Sessions = { totalPaise: number; refundPaise: number; sessions: number; done: number; status: string }
/** The venue earns a package session by session. What was never used is earned when it ends. */
export function packageEarned({ totalPaise, refundPaise, sessions, done, status }: Sessions) {
  const kept = Math.max(0, totalPaise - refundPaise)
  return status === 'active' ? Math.floor((kept * Math.min(done, sessions)) / sessions) : status === 'awaiting_payment' ? 0 : kept
}
/** A customer takes a package back only while nothing of it is booked. The venue gives the unused sessions back. */
export function packageRefund({ totalPaise, refundPaise, sessions, used }: { totalPaise: number; refundPaise: number; sessions: number; used: number }, isVenue: boolean) {
  if (!isVenue && used) return 0
  return Math.max(0, Math.min(totalPaise - refundPaise, Math.floor((totalPaise * (sessions - used)) / sessions)))
}
