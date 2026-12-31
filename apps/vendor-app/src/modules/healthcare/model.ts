import type { AppointmentDto, HealthcareState, OnlineMode, PartnerStep } from '@shared/contracts/healthcare'
import type { WeekHours, Weekday } from '@shared/contracts/booking'

/** Words, times and steps of appointments for the clinic. No screens here. */

const DAY = 86_400_000
const IST = 330 * 60_000
const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
export const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const satisfies readonly Weekday[]

/** The Indian date of a moment, as "2026-12-31". */
export const dateOf = (at: number | string) => new Date(new Date(at).getTime() + IST).toISOString().slice(0, 10)
export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10)
export function showDay(date: string, today: string) {
  if (date === today) return 'Today'
  if (date === addDays(today, 1)) return 'Tomorrow'
  const day = new Date(`${date}T00:00:00Z`)
  return `${weekdays[(day.getUTCDay() + 6) % 7]!.slice(0, 3)}, ${day.getUTCDate()} ${months[day.getUTCMonth()]}`
}
/** With the year, for the history. */
export function showDate(date: string) {
  const day = new Date(`${date}T00:00:00Z`)
  return `${day.getUTCDate()} ${months[day.getUTCMonth()]} ${day.getUTCFullYear()}`
}
export type HistoryPeriod = 'today' | 'week' | 'month' | 'lastMonth' | 'all'
/** The first and last day of a period, both included. */
export function historyDays(period: HistoryPeriod, today: string): { from?: string; to?: string } {
  const first = `${today.slice(0, 7)}-01`
  if (period === 'today') return { from: today, to: today }
  if (period === 'week') return { from: addDays(today, -6), to: today }
  if (period === 'month') return { from: first, to: today }
  if (period === 'all') return {}
  const last = addDays(first, -1)
  return { from: `${last.slice(0, 7)}-01`, to: last }
}
export function showTime(iso: string) {
  const at = new Date(new Date(iso).getTime() + IST)
  const hour = at.getUTCHours()
  return `${hour % 12 || 12}:${String(at.getUTCMinutes()).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`
}

export const statusNames: Record<HealthcareState, string> = {
  arrived: 'Arrived', awaiting_payment: 'Waiting for payment', cancelled: 'Cancelled', completed: 'Completed', confirmed: 'Confirmed',
  declined: 'Rejected', expired: 'Not paid in time', no_show: 'Did not come', requested: 'New request',
}
export const toneOf = (status: HealthcareState) =>
  status === 'confirmed' || status === 'completed' ? ('success' as const)
  : status === 'requested' || status === 'awaiting_payment' ? ('warning' as const)
  : status === 'arrived' ? ('info' as const) : ('danger' as const)

type Planned = Pick<AppointmentDto, 'id' | 'status' | 'startAt'>
/**
 * Every booking for the first page, in the order the clinic needs them. New requests are left out: they stand above.
 * Of two answers about the same booking, the one in `fresh` counts.
 */
export function groupBookings<T extends Planned>(list: readonly T[], fresh: readonly T[], now: number) {
  const today = dateOf(now)
  const all = [...new Map([...list, ...fresh].map((one) => [one.id, one])).values()]
    .filter(({ status }) => status !== 'requested')
    .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))
  const isOpen = ({ status }: T) => status === 'awaiting_payment' || status === 'confirmed' || status === 'arrived'
  const open = all.filter(isOpen)
  return [
    ['Today', open.filter(({ startAt }) => dateOf(startAt) === today)],
    ['Earlier, not finished', open.filter(({ startAt }) => dateOf(startAt) < today)],
    ['Upcoming', open.filter(({ startAt }) => dateOf(startAt) > today)],
    ['Past', all.filter((one) => !isOpen(one)).reverse()],
  ] as const
}

/** How long the clinic still has: "4:05" in the last hour, "2 h 10 min" before. Empty when the time is over. */
export function timeLeft(until: string, now: number) {
  const seconds = Math.floor((Date.parse(until) - now) / 1000)
  if (seconds <= 0) return ''
  if (seconds < 3600) return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  return `${Math.floor(seconds / 3600)} h ${Math.floor((seconds % 3600) / 60)} min`
}
/** How well the clinic knows whoever booked, and whether they came before. */
export const customerNote = ({ visits, missed }: NonNullable<AppointmentDto['customer']>) =>
  [visits ? `${visits} earlier ${visits === 1 ? 'visit' : 'visits'} here` : 'New customer here', missed ? `did not come ${missed} ${missed === 1 ? 'time' : 'times'} in a year` : ''].filter(Boolean).join(', ')

/** The step that says no: a request is declined, one that was confirmed is cancelled. */
export const refusal = (status: HealthcareState) => (status === 'requested' ? ('declined' as const) : ('cancelled' as const))
export function greeting(now: number) {
  const hour = new Date(now + IST).getUTCHours()
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
}

const online: readonly string[] = ['video', 'audio', 'chat'] satisfies OnlineMode[]
export const canJoin = (call: AppointmentDto['call'], now: number) => call !== null && now >= Date.parse(call.from) && now < Date.parse(call.until)

/** What the clinic can do with an appointment now, the usual step first. */
export function stepsFor({ status, startAt, mode, call }: Pick<AppointmentDto, 'status' | 'startAt' | 'mode' | 'call'>, now: number): PartnerStep['to'][] {
  if (status === 'requested') return ['confirmed', 'declined']
  if (status === 'arrived') return ['completed', 'cancelled']
  if (status !== 'confirmed') return []
  // It starts by itself when both have joined. Only a clinic that waited there can say that nobody came.
  if (online.includes(mode)) return [...(call?.isClinicIn && Date.parse(startAt) <= now ? (['no_show'] as const) : []), 'cancelled']
  return [
    ...(dateOf(startAt) === dateOf(now) ? (['arrived'] as const) : []),
    ...(Date.parse(startAt) <= now ? (['no_show'] as const) : []),
    'cancelled',
  ]
}

/** "500" or "499.50" rupees as paise. NaN for anything else, so the contract refuses it. */
export const toPaise = (typed: string) => (/^\d+(\.\d{1,2})?$/.test(typed.trim()) ? Math.round(Number(typed) * 100) : NaN)
export const rupees = (paise: number) => `${paise < 0 ? '−' : ''}₹${(Math.abs(paise) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
export const wholeNumber = (typed: string) => (/^\d+$/.test(typed.trim()) ? Number(typed) : NaN)

/* ---------- The form of the working hours ---------- */

export type Slot = { open: string; close: string }
export type HoursForm = Record<Weekday, Slot[]>
export const toForm = (hours: WeekHours | null | undefined): HoursForm =>
  Object.fromEntries(weekdays.map((day) => [day, (hours?.[day] ?? []).map((slot) => ({ ...slot }))])) as HoursForm
/** A closed day is left out. */
export const fromForm = (form: HoursForm): WeekHours => Object.fromEntries(weekdays.filter((day) => form[day].length).map((day) => [day, form[day]]))
/** Puts the colon in while someone types: 0930 becomes 09:30. */
export function maskTime(text: string) {
  const digits = text.replace(/\D/g, '').slice(0, 4)
  return digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits
}
