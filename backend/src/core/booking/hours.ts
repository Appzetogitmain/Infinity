import { weekdays, type DayExceptions, type WeekHours } from '@contracts/booking'

/** A stretch of time in milliseconds. The end is not part of it. */
export type Span = { start: number; end: number }

const MINUTE = 60_000
const DAY = 86_400_000
/** India has one time zone and no summer time. */
const IST = 330 * MINUTE

/** The Indian calendar date of a moment, as "2026-12-31". */
export const dateOf = (at: number | Date) => new Date(Number(at) + IST).toISOString().slice(0, 10)
export const startOfDate = (date: string) => Date.parse(`${date}T00:00:00Z`) - IST
export const addDays = (date: string, days: number) => dateOf(startOfDate(date) + days * DAY)

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))

/** When something is open on one date. */
export function openOn(date: string, week: WeekHours, exceptions: DayExceptions = []): Span[] {
  const midnight = startOfDate(date)
  const weekday = weekdays[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7]!
  const slots = exceptions.find((day) => day.date === date)?.slots ?? week[weekday] ?? []
  return slots
    .map(({ open, close }) => ({ start: midnight + minutesOf(open) * MINUTE, end: midnight + minutesOf(close) * MINUTE }))
    .sort((a, b) => a.start - b.start)
}

/** The time that is in both lists. */
export const overlap = (a: Span[], b: Span[]): Span[] =>
  a.flatMap((x) =>
    b
      .map((y) => ({ start: Math.max(x.start, y.start), end: Math.min(x.end, y.end) }))
      .filter((span) => span.end > span.start)
  )

/** `minutes` of opening time after `from`. Used for "answer within 30 working minutes". Null: it does not open in 14 days. */
export function afterOpenMinutes(from: number, minutes: number, week: WeekHours, exceptions: DayExceptions = []) {
  let left = minutes * MINUTE
  for (let day = 0; day < 14; day++) {
    for (const span of openOn(addDays(dateOf(from), day), week, exceptions)) {
      const start = Math.max(span.start, from)
      if (start >= span.end) continue
      if (span.end - start >= left) return start + left
      left -= span.end - start
    }
  }
  return null
}
