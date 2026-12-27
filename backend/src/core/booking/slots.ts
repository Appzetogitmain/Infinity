import type { Span } from './hours'

const MINUTE = 60_000

/** How long one piece of work takes. In the gap the person may be free, but the place is not. */
export type Work = {
  minutes: number
  gapMinutes: number
  finishMinutes: number
  cleanupMinutes: number
  /** The person may serve somebody else in the gap. */
  isGapFree: boolean
}

/** Somebody or something that can be booked: when it works, and when it is taken. */
export type Bookable = { id: string; open: Span[]; busy: Span[] }

/** One step of a visit. `people` and `places` are the ones that can do it, best first. */
export type Step = { work: Work; people: Bookable[]; places: Bookable[] }
export type Placed = { personId: string; placeId: string; start: number; end: number; personBusy: Span[]; placeBusy: Span[] }

const hits = (a: Span, b: Span) => a.start < b.end && b.start < a.end
const isFree = ({ open, busy }: Bookable, spans: Span[]) =>
  spans.every((span) => open.some((o) => o.start <= span.start && span.end <= o.end) && !busy.some((b) => hits(b, span)))

/** The parts of a step on the clock. */
export function spansOf(work: Work, start: number) {
  const gapStart = start + work.minutes * MINUTE
  const gapEnd = gapStart + work.gapMinutes * MINUTE
  const end = gapEnd + work.finishMinutes * MINUTE
  const clean = end + work.cleanupMinutes * MINUTE
  const whole = { start, end: clean }
  const split = [{ start, end: gapStart }, { start: gapEnd, end: clean }].filter((span) => span.end > span.start)
  return { end, clean, personBusy: work.isGapFree && work.gapMinutes ? split : [whole], placeBusy: [whole] }
}

/**
 * Who does each step when the visit starts at `start`, or null when it does not fit. The steps follow each other, so
 * every step can be decided by itself. The same person and place go on when they can, so the customer moves less.
 */
export function placeVisit(steps: Step[], start: number): Placed[] | null {
  const placed: Placed[] = []
  let at = start
  for (const { work, people, places } of steps) {
    const { end, clean, personBusy, placeBusy } = spansOf(work, at)
    const before = placed.at(-1)
    const pick = (list: Bookable[], spans: Span[], last?: string) => {
      const free = list.filter((one) => isFree(one, spans))
      return free.find((one) => one.id === last) ?? free[0]
    }
    const person = pick(people, personBusy, before?.personId)
    const place = pick(places, placeBusy, before?.placeId)
    if (!person || !place) return null
    placed.push({ personId: person.id, placeId: place.id, start: at, end, personBusy, placeBusy })
    at = clean
  }
  return placed
}

/** Every start inside `within` that works, `stepMinutes` apart. */
export function findStarts(steps: Step[], within: Span[], stepMinutes: number, earliest: number) {
  const step = stepMinutes * MINUTE
  return within.flatMap(({ start, end }) => {
    const found: { start: number; placed: Placed[] }[] = []
    for (let at = start; at < end; at += step) {
      if (at < earliest) continue
      const placed = placeVisit(steps, at)
      if (placed) found.push({ start: at, placed })
    }
    return found
  })
}
