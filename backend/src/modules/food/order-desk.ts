import type { DashboardPeriod } from '@contracts/food/order-desk'

/** The days of the admin's order pages. Days are counted in Indian time; the server runs in UTC. */

const DAY = 86_400_000
const INDIA = 5.5 * 3_600_000

/** The moment a day such as "2026-12-24" starts in India. */
export const dayStart = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - INDIA)
/** The moment after it ends. */
export const dayEnd = (day: string) => new Date(dayStart(day).getTime() + DAY)

const indianDay = (now: number) => new Date(now + INDIA).toISOString().slice(0, 10)
export const yearStart = (now: number) => dayStart(`${indianDay(now).slice(0, 4)}-01-01`)

/** Where a period starts: today and this year by the calendar, a week and a month as the last 7 and 30 days. */
export function periodStart(period: DashboardPeriod, now: number) {
  if (period === 'today') return dayStart(indianDay(now))
  if (period === 'week') return new Date(now - 7 * DAY)
  if (period === 'month') return new Date(now - 30 * DAY)
  if (period === 'year') return yearStart(now)
  return null
}
