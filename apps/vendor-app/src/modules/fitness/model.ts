import type { BookingDto, MembershipDto } from '@shared/contracts/fitness'

/** The same as LATE_ENTRY_MINUTES in the contract. Tests read this file without the contracts. */
const LATE_ENTRY_MINUTES = 10

/** ₹1,200, or ₹1,200.50 when there are paise. */
export function rupees(paise: number) {
  const [whole = '0', part] = (Math.abs(paise) / 100).toFixed(paise % 100 ? 2 : 0).split('.')
  const grouped = whole.replace(/(\d)(?=(\d\d)+\d$)/g, '$1,')
  return `${paise < 0 ? '−' : ''}₹${grouped}${part ? `.${part}` : ''}`
}
/** "120.50" → 12050. Undefined when it is not a price. */
export function toPaise(text: string) {
  return /^\d{1,6}(\.\d{1,2})?$/.test(text.trim()) ? Math.round(Number(text) * 100) : undefined
}
export const inForm = (paise: number) => String(paise / 100)

/** "9:5" is refused, "9:05" → "09:05". Empty stays empty. Undefined when it is not a time. */
export function toTime(text: string) {
  const clean = text.trim()
  if (clean === '') return ''
  const found = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/.exec(clean)
  return found ? `${found[1]!.padStart(2, '0')}:${found[2]}` : undefined
}
/** Digits only. Undefined when it is not a whole number. */
export const toCount = (text: string) => (/^\d{1,4}$/.test(text.trim()) ? Number(text) : undefined)

/* Days and times are always those of India, whatever the clock of the phone says. India is 5:30 ahead of UTC all year. */
const INDIA = 330 * 60_000
const DAY = 86_400_000
const inIndia = (at: Date) => new Date(at.getTime() + INDIA)
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** Days in a row as "2026-12-24". They start today, or `skip` days from today: -7 is a week ago. */
export const nextDays = (count: number, now = new Date(), skip = 0) =>
  Array.from({ length: count }, (_, i) => inIndia(new Date(now.getTime() + (skip + i) * DAY)).toISOString().slice(0, 10))
/** Seven days. Week 0 starts today, week -1 is the seven days before. */
export const weekFrom = (week: number, now = new Date()) => nextDays(7, now, week * 7)
/** The first class can be 90 days ahead, and be repeated for 11 more weeks. */
export const FIRST_CLASS_WEEKS = 12
export const TIMETABLE_WEEKS = FIRST_CLASS_WEEKS + 11
/** How far back the attendance of old classes can be read. */
export const PAST_WEEKS = 12
/** "2026-12-24" → "Thu 24 Dec" */
export function showDay(day: string) {
  const at = new Date(`${day}T00:00:00Z`)
  return `${weekdays[at.getUTCDay()]} ${at.getUTCDate()} ${months[at.getUTCMonth()]}`
}
export const dayOf = (iso: string) => inIndia(new Date(iso)).toISOString().slice(0, 10)
/** 7:05 pm */
export function showTime(iso: string) {
  const at = inIndia(new Date(iso))
  const hour = at.getUTCHours()
  return `${hour % 12 || 12}:${String(at.getUTCMinutes()).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`
}
export const showDate = (iso: string) => `${showDay(dayOf(iso))}, ${showTime(iso)}`
/** The 6 digits of an entry code, from a QR code or typed with spaces. Undefined when there are none. */
export const codeIn = (text: string) => /^\d{6}$/.exec(text.replace(/\s/g, ''))?.[0]
/** "25-12-2026" or "2026-12-25" → "2026-12-25". Undefined when it is not a day. */
export function toDay(text: string) {
  const parts = text.trim().split(/[-/. ]+/)
  const [year, month, date] = parts[0]?.length === 4 ? parts : [...parts].reverse()
  const day = `${year}-${month?.padStart(2, '0')}-${date?.padStart(2, '0')}`
  const at = new Date(`${day}T00:00:00Z`)
  return parts.length === 3 && !Number.isNaN(at.getTime()) && at.toISOString().startsWith(day) ? day : undefined
}
/** The moment of a day and a time in India. */
export const momentOf = (day: string, time: string) => new Date(`${day}T${time}:00+05:30`).toISOString()

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info'
const bookingLabels: Record<BookingDto['status'], [string, Tone]> = {
  requested: ['Answer now', 'warning'],
  awaiting_payment: ['Paying now', 'warning'],
  waitlisted: ['Waitlist', 'info'],
  confirmed: ['Booked', 'success'],
  checked_in: ['Checked in', 'success'],
  completed: ['Attended', 'neutral'],
  no_show: ['Did not come', 'danger'],
  expired: ['Expired', 'neutral'],
  cancelled: ['Cancelled', 'neutral'],
}
/** Entry closes this long after the start. From then on someone can be written down as absent. */
export const canBeMissed = (startsAt: string, now = new Date()) => now.getTime() > Date.parse(startsAt) + LATE_ENTRY_MINUTES * 60_000
export const describeBooking = (status: BookingDto['status']) => bookingLabels[status]
const memberLabels: Record<MembershipDto['status'], [string, Tone]> = {
  awaiting_payment: ['Paying now', 'warning'],
  active: ['Active', 'success'],
  frozen: ['Frozen', 'info'],
  expired: ['Ended', 'neutral'],
  cancelled: ['Cancelled', 'neutral'],
}
export const describeMember = (status: MembershipDto['status']) => memberLabels[status]

/** Those who come first, then the waitlist in order, then everyone who gave the place up. */
export function sortRoster<T extends Pick<BookingDto, 'status' | 'waitlistNumber' | 'createdAt'>>(bookings: readonly T[]) {
  const rank = ({ status }: T) => ['confirmed', 'checked_in', 'completed', 'no_show', 'awaiting_payment', 'waitlisted'].indexOf(status)
  const place = (booking: T) => (rank(booking) < 0 ? 9 : rank(booking) < 4 ? 0 : rank(booking))
  return [...bookings].sort(
    (a, b) => place(a) - place(b) || (a.waitlistNumber ?? 0) - (b.waitlistNumber ?? 0) || a.createdAt.localeCompare(b.createdAt)
  )
}

/** The tabs of the Members page. */
export const memberGroups = [['current', 'Current'], ['ending', 'Ending soon'], ['frozen', 'Frozen'], ['offline', 'Paid at the desk'], ['past', 'Past']] as const
export type MemberGroup = (typeof memberGroups)[number][0]
export function inGroup({ status, daysLeft, paymentStatus }: Pick<MembershipDto, 'status' | 'daysLeft'> & Partial<Pick<MembershipDto, 'paymentStatus'>>, group: MemberGroup) {
  if (group === 'offline') return paymentStatus === 'offline' && (status === 'active' || status === 'frozen')
  if (group === 'past') return status === 'expired' || status === 'cancelled'
  if (group === 'frozen') return status === 'frozen'
  if (group === 'ending') return status === 'active' && daysLeft <= 7
  return status === 'active' || status === 'frozen'
}
