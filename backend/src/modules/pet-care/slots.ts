import type { Place } from '@contracts/pet-care'
import type { Hours, OpenTime } from '@contracts/pet-care/partner'
import { momentOf, plusMinutes, today, weekdayOf } from './days'

/** The free times of a provider. Nothing here reads the database, so it is tested without one. */

type Busy = { startsAt: Date; endsAt: Date }
/** Two starts are this far apart. */
const STEP = 30

/** A van has the hours of visits at home. */
const kindOf = (place: Place): OpenTime['kind'] => (place === 'center' ? 'center' : 'home')

/** How many are there at the busiest moment between two times. Two that follow each other count as one. */
export function mostAtOnce(busy: readonly Busy[], from: Date, to: Date) {
  const during = busy.filter(({ startsAt, endsAt }) => startsAt < to && endsAt > from)
  const moments = [from, ...during.map(({ startsAt }) => startsAt).filter((at) => at > from)]
  return Math.max(...moments.map((at) => during.filter(({ startsAt, endsAt }) => startsAt <= at && endsAt > at).length))
}

type Wanted = { hours: Hours; day: string; place: Place; minutes: number; capacity: number; busy: readonly Busy[]; earliest: Date }

/** The start of every time on that day with a free place, for as long as the service takes. */
export function freeSlots({ hours, day, place, minutes, capacity, busy, earliest }: Wanted) {
  if (hours.closedDays.includes(day)) return []
  return hours.week
    .filter(({ weekday, kind }) => weekday === weekdayOf(day) && kind === kindOf(place))
    .sort((a, b) => a.from.localeCompare(b.from))
    .flatMap(({ from, to }) => {
      const free: Date[] = []
      const closes = momentOf(day, to)
      for (let at = momentOf(day, from); plusMinutes(at, minutes) <= closes; at = plusMinutes(at, STEP)) {
        if (at >= earliest && mostAtOnce(busy, at, plusMinutes(at, minutes)) < capacity) free.push(at)
      }
      return free
    })
}

export function isOpenAt({ week, closedDays }: Hours, kinds: readonly OpenTime['kind'][], now: Date) {
  const day = today(now)
  if (closedDays.includes(day)) return false
  return week.some(
    ({ weekday, kind, from, to }) => weekday === weekdayOf(day) && kinds.includes(kind) && momentOf(day, from) <= now && momentOf(day, to) > now
  )
}
