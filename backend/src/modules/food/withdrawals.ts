import { withdrawalStatuses, type WithdrawalStatus } from '@contracts/food/withdrawals'

/** The rules of payout requests. Nothing here reads the database; the flow is explained in withdrawals.service. */

const INDIA = 5.5 * 3_600_000

/** Who changes a request: the restaurant's owner, or an admin. */
export type Mover = 'owner' | 'admin'

/**
 * What each side may turn a request into.
 * The owner can only take back a request nobody has answered. An admin approves first and pays after,
 * and can still reject an approved one, such as when the balance changed in between.
 */
const moves: Record<Mover, Partial<Record<WithdrawalStatus, readonly WithdrawalStatus[]>>> = {
  owner: { requested: ['cancelled'] },
  admin: { requested: ['approved', 'rejected'], approved: ['paid', 'rejected'] },
}

export const canMove = (from: string, to: WithdrawalStatus, by: Mover) =>
  (moves[by][from as WithdrawalStatus] ?? []).includes(to)

/** The statuses a request can be in just before it becomes `to`. */
export const statusesBefore = (to: WithdrawalStatus, by: Mover) => withdrawalStatuses.filter((from) => canMove(from, to, by))

/** A request that still waits holds its amount back from the next one. */
export const openStatuses = withdrawalStatuses.filter((status) => moves.admin[status])
export const isOpen = (status: string) => openStatuses.includes(status as WithdrawalStatus)

/** The most a new request can ask for: what is due, less what waiting requests already ask for. */
export const requestablePaise = (duePaise: number, openPaise: number) => Math.max(duePaise - openPaise, 0)

/**
 * Why this amount cannot be requested, or nothing when it can. `open` is how many requests still wait.
 * `minimumPaise` is the admin's limit for one request; 0 is no limit.
 */
export function requestProblem(
  amountPaise: number,
  balance: { duePaise: number; openPaise: number; open: number },
  minimumPaise = 0
) {
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) return { field: 'amountPaise', message: 'Enter an amount above zero.' } as const
  if (balance.open > 0) {
    return { field: null, message: 'Your last payout request is still waiting. You can ask again when it is paid or closed.' } as const
  }
  const most = requestablePaise(balance.duePaise, balance.openPaise)
  if (most <= 0) return { field: 'amountPaise', message: 'Nothing is due to you right now.' } as const
  if (amountPaise < minimumPaise) {
    return { field: 'amountPaise', message: `The smallest payout you can ask for is Rs ${(minimumPaise / 100).toFixed(2)}.` } as const
  }
  if (amountPaise > most) {
    return { field: 'amountPaise', message: `You can ask for at most Rs ${(most / 100).toFixed(2)}.` } as const
  }
  return null
}

/** The day in India at this moment, as "2026-12-24". The books are kept in Indian time; the server runs in UTC. */
export const indianDay = (now: number) => new Date(now + INDIA).toISOString().slice(0, 10)

/** The first and the last day of a month given as "2026-12". */
export function monthDays(month: string) {
  const [year = 0, number = 1] = month.split('-').map(Number)
  // Day 0 of the next month is the last day of this one. Plain dates are counted in UTC.
  const last = new Date(Date.UTC(year, number, 0)).getUTCDate()
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` }
}
