/** The list of waiting requests. No screens here. */

/** How long a delivery request asks for an answer, as on the card over other apps. It can be accepted after that too. */
export const ANSWER_SECONDS = 60

/** Whole seconds left to answer a delivery request, or 0. */
export const answerLeft = (askedAt: string, now: number) =>
  Math.min(ANSWER_SECONDS, Math.max(0, Math.ceil(ANSWER_SECONDS - (now - Date.parse(askedAt)) / 1000)))

/**
 * The same requests in the order they arrived: a new one goes to the end, so no card moves under the driver's finger.
 * Returns `before` itself when nothing changed.
 */
export function keepOrder(before: readonly string[], waiting: readonly string[]): readonly string[] {
  const kept = before.filter((key) => waiting.includes(key))
  const next = [...kept, ...waiting.filter((key) => !kept.includes(key))]
  return next.length === before.length && next.every((key, i) => key === before[i]) ? before : next
}
