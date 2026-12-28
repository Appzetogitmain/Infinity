import { ADULT } from '@contracts/fitness'
import type { SlotDto } from '@contracts/fitness/resources'
import { DAY, MINUTE, startOfDay } from './rules'

/** The hours of a court or a trainer. Nothing here reads the database, so it is tested without one. */

export type Span = { startsAt: Date; endsAt: Date }
type Hours = {
  openTime: string; closeTime: string; days: number[]; slotMinutes: number; gapMinutes: number
  pricePaise: number; peakPricePaise: number; peakFrom: string; peakTo: string
}

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))

/** Whether two things cannot both happen. `gapMinutes` stays free between them. */
export const clash = (a: Span, b: Span, gapMinutes = 0) =>
  a.startsAt.getTime() < b.endsAt.getTime() + gapMinutes * MINUTE && b.startsAt.getTime() < a.endsAt.getTime() + gapMinutes * MINUTE

/** Every hour of a day in India, also those that are taken or over. */
export function slotsOf(hours: Hours, day: string, taken: Span[], closed: Span[], now: Date): (SlotDto & { endsAt: Date })[] {
  if (!hours.days.includes(new Date(`${day}T00:00:00Z`).getUTCDay())) return []
  const start = startOfDay(day).getTime()
  const slots = []
  for (let at = minutesOf(hours.openTime); at + hours.slotMinutes <= minutesOf(hours.closeTime); at += hours.slotMinutes + hours.gapMinutes) {
    const span = { startsAt: new Date(start + at * MINUTE), endsAt: new Date(start + (at + hours.slotMinutes) * MINUTE) }
    const isPeak = hours.peakFrom !== '' && at >= minutesOf(hours.peakFrom) && at < minutesOf(hours.peakTo)
    slots.push({
      startsAt: span.startsAt.toISOString(),
      endsAt: span.endsAt,
      isPeak,
      pricePaise: isPeak ? hours.peakPricePaise : hours.pricePaise,
      isFree: span.startsAt > now && !taken.some((one) => clash(span, one, hours.gapMinutes)) && !closed.some((one) => clash(span, one)),
    })
  }
  return slots
}

/** The days a closure covers, as moments. Both days are counted in. */
export const daysSpan = (from: string, to: string): Span => ({ startsAt: startOfDay(from), endsAt: new Date(startOfDay(to).getTime() + DAY) })

/** Why someone of this age cannot take part. Empty when they can. Without a lower limit a class is for adults. */
export function ageProblem(age: number, { minAge, maxAge }: { minAge: number | null; maxAge: number | null }) {
  const from = minAge ?? ADULT
  if (age < from) return `This class is for ${from} years and older.`
  return maxAge !== null && age > maxAge ? `This class is for up to ${maxAge} years.` : ''
}
