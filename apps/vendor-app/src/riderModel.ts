/** What an order says about its delivery partner. The same for every kind of shop. */

/** The server allows asking the delivery partners again once in this time. */
export const RESEND_SECONDS = 30

/** An accepted order that nobody has picked up and no delivery partner has taken: they can be asked again. */
export const needsRider = ({ status, driver }: { status: string; driver: unknown }) =>
  !driver && (status === 'confirmed' || status === 'preparing' || status === 'ready_for_pickup')

/** Whether the delivery partner who took the order still has something to do with it. */
export const isUnfinished = (status: string) => status !== 'delivered' && !status.startsWith('cancelled')

/**
 * When the partners may be asked again, by the phone's clock. `seen` is when this phone first showed `askedAt`,
 * which is the server's time: a phone whose clock is behind must not wait longer than the 30 seconds.
 */
export const resendFrom = (askedAt: string | null, seen: number) => (askedAt ? Math.min(Date.parse(askedAt), seen) + RESEND_SECONDS * 1000 : 0)

export const secondsLeft = (from: number, now: number) => Math.min(RESEND_SECONDS, Math.max(0, Math.ceil((from - now) / 1000)))
