import { useContext, useEffect } from 'react'
import { BackHandler } from 'react-native'
import type { OwnedRestaurantDto } from '@shared/contracts/food'
import { Shown } from '../../../ui'

/** What every page of the "More" list gets. */
export type MoreProps = { shop: OwnedRestaurantDto; onBack: () => void }

/**
 * The phone's back button does `onBack` while the page is on screen.
 * A page with a page inside it gives the inner one's close here, so there is only ever one listener to win.
 */
export function useBack(onBack: () => void) {
  const isShown = useContext(Shown)
  useEffect(() => {
    if (!isShown) return
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack()
      return true
    })
    return () => button.remove()
  }, [onBack, isShown])
}

/* ---------- Days. The books are kept in Indian time, whatever the phone's clock says. ---------- */

const DAY = 86_400_000
const INDIA = 5.5 * 3_600_000
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** The day in India at the moment `now`, or `daysBack` days before it, as "2026-12-24". */
export const indianDay = (now: number, daysBack = 0) => new Date(now + INDIA - daysBack * DAY).toISOString().slice(0, 10)

export const ranges = [['today', 'Today'], ['week', '7 days'], ['month', '30 days']] as const
export type Range = (typeof ranges)[number][0]
const lengths: Record<Range, number> = { month: 30, today: 1, week: 7 }

/** The first and the last day of a range that ends today. */
export const rangeOf = (range: Range, now: number) => ({ from: indianDay(now, lengths[range] - 1), to: indianDay(now) })

/** "2026-12-24" → "24 Dec", and with the year "24 Dec 2026". */
export function dayLabel(day: string, withYear = false) {
  const [year = '', month = '1', date = '1'] = day.split('-')
  return `${Number(date)} ${months[Number(month) - 1] ?? ''}${withYear ? ` ${year}` : ''}`
}

/** "2026-12-24" → "Thu" */
export const weekdayOf = (day: string) => weekdays[new Date(`${day}T00:00:00Z`).getUTCDay()] ?? ''

/** A moment by the phone's clock: "24 Dec 2026, 7:05 pm". */
export function when(iso: string) {
  const at = new Date(iso)
  const time = `${at.getHours() % 12 || 12}:${String(at.getMinutes()).padStart(2, '0')} ${at.getHours() < 12 ? 'am' : 'pm'}`
  return `${at.getDate()} ${months[at.getMonth()] ?? ''} ${at.getFullYear()}, ${time}`
}

/** Puts the dashes in while a date is typed: "20270331" → "2027-03-31". */
export function maskDay(text: string) {
  const digits = text.replace(/\D/g, '').slice(0, 8)
  return [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6, 8)].filter(Boolean).join('-')
}
