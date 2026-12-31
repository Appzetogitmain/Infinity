import { monthName } from './columns'

/** Numbers and days as the dashboards write them. */

const short = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 })
export const shortRupees = (paise: number) => short.format(paise / 100)
export const whole = (value: number) => value.toLocaleString('en-IN')
export const total = <T>(list: T[], value: (one: T) => number) => list.reduce((sum, one) => sum + value(one), 0)

/** "2026-12-24" → "24 Dec" */
export const dayName = (day: string) => `${Number(day.slice(8))} ${monthName(Number(day.slice(5, 7)))}`
export const weekday = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short' })
