/* Days and times are always those of India, whatever the clock of the computer says. India is 5:30 ahead of UTC all year. */
const INDIA = 330 * 60_000
const DAY = 86_400_000
const inIndia = (at: Date) => new Date(at.getTime() + INDIA).toISOString()

export const dayOf = (at: string | Date) => inIndia(new Date(at)).slice(0, 10)
export const today = () => dayOf(new Date())
export const addDays = (day: string, count: number) => new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY).toISOString().slice(0, 10)
/** The Monday of the week of this day. */
export const mondayOf = (day: string) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7))
/** The moment of a day and a time such as "06:30" in India. */
export const momentOf = (day: string, time: string) => new Date(`${day}T${time}:00+05:30`).toISOString()

const shown = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', ...options })
  return (day: string) => format.format(new Date(`${day}T00:00:00Z`))
}
/** "Thu, 24 Dec" */
export const showDay = shown({ weekday: 'short', day: 'numeric', month: 'short' })
/** "24 Dec 2026" */
export const fullDay = shown({ day: 'numeric', month: 'short', year: 'numeric' })
const clock = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })
export const showTime = (iso: string) => clock.format(new Date(iso))

export const plural = (count: number, word: string) => `${count.toLocaleString('en-IN')} ${word}${count === 1 ? '' : 's'}`
/** "1499.50" → 149950. NaN when it is not a price, so the contract refuses it. */
export const paise = (text: string) => (/^\d{1,6}(\.\d{1,2})?$/.test(text.trim()) ? Math.round(Number(text) * 100) : Number.NaN)

/** Those who come first, then the waitlist in order, then everyone who gave the place up. */
const order = ['confirmed', 'checked_in', 'completed', 'no_show', 'awaiting_payment', 'waitlisted', 'expired', 'cancelled']
export const sortRoster = <T extends { status: string; waitlistNumber: number | null; createdAt: string }>(bookings: readonly T[]) => {
  const rank = ({ status }: T) => Math.max(3, order.indexOf(status))
  return [...bookings].sort((a, b) => rank(a) - rank(b) || (a.waitlistNumber ?? 0) - (b.waitlistNumber ?? 0) || a.createdAt.localeCompare(b.createdAt))
}
