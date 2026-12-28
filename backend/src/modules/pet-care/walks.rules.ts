import { MAX_WALK_PETS, walkMinutes, type WalkPrice } from '@contracts/pet-care'
import type { PetCareSettings } from '@contracts/pet-care/admin'
import { metersBetween, type Point } from '@/core/location/geo'

/** The rules of a walk that need no database. */

type At = Point & { at: Date }

/** Faster than this is a wrong place from the phone, not a walk: 7 metres in a second. */
const MAX_SPEED = 7
/** A phone that lies still moves a little on the map. */
const MIN_STEP = 4

/** The way walked, without the jumps a phone makes between tall houses. */
export function walkedMeters(points: readonly At[]) {
  let meters = 0
  let last = points[0]
  for (const point of points.slice(1)) {
    if (!last) break
    const step = metersBetween(last, point)
    const seconds = (point.at.getTime() - last.at.getTime()) / 1000
    if (step < MIN_STEP || step > MAX_SPEED * seconds) continue
    meters += step
    last = point
  }
  return Math.round(meters)
}

export const offered = ({ walkPrices, walkVisitFeePaise, freeCancelHours }: PetCareSettings): WalkPrice[] =>
  walkMinutes.filter((minutes) => walkPrices[minutes].pricePaise > 0).map((minutes) => ({ minutes, ...walkPrices[minutes], visitFeePaise: walkVisitFeePaise, freeCancelHours }))

type Joined = { startsAt: Date; minutes: number; allowsGroup: boolean; dogs: number }
const endOf = ({ startsAt, minutes }: Joined) => startsAt.getTime() + minutes * 60_000

/** Dogs of different homes walk together only when every owner said yes, and never more than one person can hold. */
export function mayJoin(walk: Joined, others: readonly Joined[]) {
  const same = others.filter((other) => other.startsAt.getTime() < endOf(walk) && endOf(other) > walk.startsAt.getTime())
  if (!same.length) return true
  return [walk, ...same].every(({ allowsGroup }) => allowsGroup) && [walk, ...same].reduce((sum, { dogs }) => sum + dogs, 0) <= MAX_WALK_PETS
}

/** Nothing was heard from the phone of the walker for this long: the tracking is lost. */
export const LOST_MS = 2 * 60_000
export const isLost = (startedAt: Date | null, lastAt: Date | null, now: Date) => now.getTime() - (lastAt ?? startedAt ?? now).getTime() > LOST_MS
