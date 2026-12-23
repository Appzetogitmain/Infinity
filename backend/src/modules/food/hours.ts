import { weekdays, type Holidays, type OpeningHours, type Weekday } from '@contracts/food'

/** Restaurants keep Indian time; the server runs in UTC. */
const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  weekday: 'long',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const DAY = 86_400_000

function localTime(at: Date) {
  const part = Object.fromEntries(clock.formatToParts(at).map(({ type, value }) => [type, value]))
  return {
    day: part.weekday as Weekday,
    date: `${part.year}-${part.month}-${part.day}`,
    minutes: Number(part.hour) * 60 + Number(part.minute),
  }
}

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
const dayBefore = (day: Weekday) => weekdays[(weekdays.indexOf(day) + 6) % 7]!

type Slot = { open: string; close: string }

/** Is this minute inside the slot? `isToday` is false for the part of yesterday's slot after midnight. */
function covers({ open, close }: Slot, minutes: number, isToday: boolean) {
  const [start, end] = [toMinutes(open), toMinutes(close)]
  if (end > start) return isToday && minutes >= start && minutes < end
  return isToday ? minutes >= start : minutes < end
}

type Schedule = {
  status: string
  isActive: boolean
  isAcceptingOrders: boolean
  pausedUntil: Date | null
  openingHours: unknown
  holidays: unknown
}

/** Why the restaurant cannot take an order now, in words for the customer. Empty when it can. */
export function closedReason(restaurant: Schedule, now = new Date()) {
  if (restaurant.status !== 'approved' || !restaurant.isActive) return 'This restaurant is not available.'
  if (!restaurant.isAcceptingOrders) return 'This restaurant is not taking orders right now.'
  if (restaurant.pausedUntil && restaurant.pausedUntil > now) {
    const back = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })
    return `This restaurant is taking a short break. It will be back at ${back.format(restaurant.pausedUntil)}.`
  }

  const hours = restaurant.openingHours as OpeningHours
  const holidays = restaurant.holidays as Holidays
  const isAlwaysOpen = Object.keys(hours).length === 0
  const slotsOn = (at: Date): Slot[] | 'all day' => {
    const { day, date } = localTime(at)
    const holiday = holidays.find((h) => h.date === date)
    return holiday ? holiday.slots : isAlwaysOpen ? 'all day' : (hours[day] ?? [])
  }

  const { minutes } = localTime(now)
  const today = slotsOn(now)
  if (today === 'all day' || today.some((slot) => covers(slot, minutes, true))) return ''
  const yesterday = slotsOn(new Date(now.getTime() - DAY))
  if (yesterday !== 'all day' && yesterday.some((slot) => covers(slot, minutes, false))) return ''

  const later = today.map((slot) => slot.open).filter((open) => toMinutes(open) > minutes).sort()[0]
  if (later) return `This restaurant is closed right now. It opens at ${later}.`
  for (let step = 1; step <= 7; step++) {
    const at = new Date(now.getTime() + step * DAY)
    const slots = slotsOn(at)
    const open = slots === 'all day' ? '00:00' : slots.map((slot) => slot.open).sort()[0]
    if (open) return `This restaurant is closed right now. It opens ${step === 1 ? 'tomorrow' : localTime(at).day} at ${open}.`
  }
  return 'This restaurant is closed right now.'
}

export const mealHours: Record<string, Slot & { label: string }> = {
  breakfast: { label: 'Breakfast', open: '05:00', close: '11:00' },
  lunch: { label: 'Lunch', open: '11:00', close: '16:00' },
  snacks: { label: 'Snacks', open: '16:00', close: '19:00' },
  dinner: { label: 'Dinner', open: '19:00', close: '23:00' },
  late_night: { label: 'Late night', open: '23:00', close: '05:00' },
}

type Serving = { availableDays: string[]; mealTimes: string[] }

/** The hours after midnight of a late-night item belong to the day before. */
export function isServedNow({ availableDays, mealTimes }: Serving, now = new Date()) {
  const { day, minutes } = localTime(now)
  const onDay = (d: Weekday) => !availableDays.length || availableDays.includes(d)
  if (!mealTimes.length) return onDay(day)
  return mealTimes.some((meal) => {
    const slot = mealHours[meal]
    if (!slot) return false
    return (covers(slot, minutes, true) && onDay(day)) || (covers(slot, minutes, false) && onDay(dayBefore(day)))
  })
}

export function describeServing({ availableDays, mealTimes }: Serving) {
  const days = availableDays.length ? ` on ${availableDays.join(', ')}` : ''
  const meals = mealTimes.length ? ` at ${mealTimes.map((m) => mealHours[m]?.label ?? m).join(', ')}` : ''
  return `served${days}${meals}`
}
