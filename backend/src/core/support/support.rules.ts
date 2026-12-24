import { randomInt } from 'node:crypto'
import type { SupportStatus } from '@contracts/support'
import { ApiError } from '../../utils/ApiError'

/** No 0/O or 1/I, so the number can be read out on the phone. */
const letters = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const NUMBER_LENGTH = 6

/** A short ticket number such as "T-7KQ2MX". `pick` chooses one of `size` letters; tests pass their own. */
export const ticketNumber = (pick: (size: number) => number = randomInt) =>
  `T-${Array.from({ length: NUMBER_LENGTH }, () => letters[pick(letters.length)]).join('')}`

/** Someone can have this many unanswered tickets, so one person cannot flood the list. */
export const MAX_OPEN_TICKETS = 20
/** The same subject and message again within this time is a double tap, not a second ticket. */
export const DUPLICATE_WINDOW_MS = 10 * 60_000

/** The statuses that still wait for someone. */
export const unfinishedStatuses: SupportStatus[] = ['open', 'in_progress']

const SUBJECT_LENGTH = 80

/** A contact form has no subject line, so the start of the message becomes the subject in the list. */
export function subjectOf(message: string) {
  const firstLine = (message.trim().split(/\r?\n/)[0] ?? '').replace(/\s+/g, ' ')
  return firstLine.length > SUBJECT_LENGTH ? `${firstLine.slice(0, SUBJECT_LENGTH - 1).trimEnd()}…` : firstLine
}

/**
 * The status of a ticket after a new message.
 * A closed ticket takes no more messages. When the person writes again on a resolved ticket it is not resolved
 * for them, so it opens again. The first answer of staff shows that someone is working on it.
 */
export function statusAfterReply(status: SupportStatus, from: 'account' | 'staff'): SupportStatus {
  if (status === 'closed') {
    throw ApiError.conflict('This ticket is closed. Please open a new one.', 'TICKET_CLOSED')
  }
  if (from === 'account') return status === 'resolved' ? 'open' : status
  return status === 'open' ? 'in_progress' : status
}
