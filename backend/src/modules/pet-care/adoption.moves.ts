import type { ApplicationState } from '@contracts/pet-care/adoption'
import { openApplicationStates } from '@contracts/pet-care/adoption'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { canMove, type AdoptionActor } from './adoption.flow'

/** Every change of a listing or an application goes through here, with a line in the history. */

export type Tx = Prisma.TransactionClient
export type By = { actor: AdoptionActor; actorId?: string | undefined }

/** Two approvals, an adoption, a withdrawal and a new application at the same moment wait for each other. */
export const lockListing = (tx: Tx, id: string) => tx.$queryRaw`SELECT id FROM pet_adoption_listings WHERE id = ${id}::uuid FOR UPDATE`

type Move = By & { from: string; to: string; note?: string }
export const noteListing = (tx: Tx, listingId: string, { actor, actorId, from, to, note = '' }: Move) =>
  tx.petAdoptionEvent.create({ data: { listingId, actor, actorId: actorId ?? null, from, to, note } })

/** Call it with the lock on the listing, and with a row that was read after it. */
export async function moveApplication(
  tx: Tx, row: { id: string; listingId: string; status: string }, to: ApplicationState, by: By, note = '', data: Prisma.PetAdoptionApplicationUncheckedUpdateInput = {}
) {
  const from = row.status as ApplicationState
  if (!canMove(by.actor, from, to)) throw ApiError.conflict('This cannot be done now.', 'INVALID_TRANSITION')
  await tx.petAdoptionApplication.update({ where: { id: row.id }, data: { ...data, status: to } })
  await tx.petAdoptionEvent.create({ data: { listingId: row.listingId, applicationId: row.id, actor: by.actor, actorId: by.actorId ?? null, from, to, note } })
}

/** Closes what is still open, with a kind message, except the one that goes on. Their cards on the phones are closed with these ids, once it is saved. */
export async function endOpen(tx: Tx, listingId: string, message: string, exceptId?: string) {
  const rows = await tx.petAdoptionApplication.findMany({ where: { listingId, status: { in: [...openApplicationStates] } } })
  const ended = rows.filter(({ id }) => id !== exceptId)
  for (const row of ended) await moveApplication(tx, row, 'rejected', { actor: 'system' }, message, { endReason: message })
  return ended.map(({ id }) => id)
}
