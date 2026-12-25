import { ApiError } from '../../utils/ApiError'

/**
 * When delivery partners were last asked to take an order, and who gave it back.
 *
 * Kept in the memory of the API process: no table holds it yet. After a restart, "asked at" is the time the order
 * was accepted again, and a partner who gave an order back can be offered it again. With more than one API
 * process this has to move to the database or to Redis.
 */

export const RESEND_WAIT = 30_000
/** No order waits this long, so what is older is forgotten. */
const KEEP = 24 * 60 * 60_000

export function riderCalls() {
  const calls = new Map<string, { at: number; gaveBack: Set<string> }>()

  /** The time it was last asked, or null while the order is not accepted. */
  const askedAt = (orderId: string, acceptedAt: Date | null) =>
    acceptedAt && new Date(Math.max(acceptedAt.getTime(), calls.get(orderId)?.at ?? 0))

  function ask(orderId: string, now: number) {
    for (const [id, call] of calls) if (now - call.at > KEEP) calls.delete(id)
    const call = calls.get(orderId) ?? { at: now, gaveBack: new Set<string>() }
    call.at = now
    calls.set(orderId, call)
    return call
  }

  return {
    askedAt,
    /** The shop asks again. Refused when the partners were asked in the last 30 seconds. */
    resend(orderId: string, acceptedAt: Date | null, now = Date.now()) {
      if (now - (askedAt(orderId, acceptedAt)?.getTime() ?? 0) < RESEND_WAIT) {
        throw new ApiError(429, 'Delivery partners were just asked. Try again in a few seconds.', 'RESEND_TOO_SOON')
      }
      ask(orderId, now)
    },
    /** A partner gave it back: the others are asked again, and this one is not offered it any more. */
    giveBack(orderId: string, accountId: string, now = Date.now()) {
      ask(orderId, now).gaveBack.add(accountId)
    },
    hasGivenBack: (orderId: string, accountId: string) => calls.get(orderId)?.gaveBack.has(accountId) ?? false,
  }
}
