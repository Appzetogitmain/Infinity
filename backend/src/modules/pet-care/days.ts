/* A day is written like "2026-12-24" and is always a day in India, which is 5:30 ahead of UTC all year. */

export const today = (now = new Date()) => new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10)
export const addDays = (day: string, count: number) => new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10)

/** A "date" column holds the day at midnight UTC. */
export const dayOf = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null
export const dateOf = (day: string | null) => (day ? new Date(`${day}T00:00:00Z`) : null)

const MINUTE = 60_000
/** "2026-12-24" and "09:30" in India → the moment. "24:00" is the end of the day. */
export const momentOf = (day: string, clock: string) => {
  const [hours = 0, minutes = 0] = clock.split(':').map(Number)
  return new Date(Date.parse(`${day}T00:00:00+05:30`) + (hours * 60 + minutes) * MINUTE)
}
/** 0 is Sunday. */
export const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay()
export const plusMinutes = (moment: Date, minutes: number) => new Date(moment.getTime() + minutes * MINUTE)

/** From this long before the agreed time a partner can begin. */
export const EARLY_MINUTES = 60
export const isTooEarly = (startsAt: Date, now = new Date()) => now < plusMinutes(startsAt, -EARLY_MINUTES)
