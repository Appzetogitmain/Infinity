import type { ApplicationDto, PlanReturn, SendFollowUp } from '@contracts/pet-care/adoption'
import { ApiError } from '@/utils/ApiError'
import { step } from './adoption.applications'
import { noteListing } from './adoption.moves'
import { isFollowUpDue, type ApplicationRow } from './adoption.view'
import { sealed } from './pets.service'

/** After the handover: how the animal is after 1 and 3 months, and the way back when it does not work out. */

const followUp = (row: ApplicationRow, id: string) => {
  const one = row.followUps.find((each) => each.id === id)
  if (!one) throw ApiError.notFound('Follow-up')
  return one
}
export const sendFollowUp = (customerId: string, id: string, followUpId: string, { photos, note }: SendFollowUp): Promise<ApplicationDto> =>
  step(id, { customerId }, async (tx, row) => {
    const one = followUp(row, followUpId)
    if (one.sentAt) throw ApiError.conflict('You have sent this already.', 'ALREADY_SENT')
    if (!isFollowUpDue(row, one)) throw ApiError.conflict('It is not time for this yet.', 'NOT_DUE')
    await tx.petAdoptionFollowUp.update({ where: { id: followUpId }, data: { photos, note: sealed(note), sentAt: new Date() } })
  })
export const answerFollowUp = (providerId: string, id: string, followUpId: string, answer: string): Promise<ApplicationDto> =>
  step(id, { providerId }, async (tx, row) => {
    if (!followUp(row, followUpId).sentAt) throw ApiError.conflict('Nothing was sent yet.', 'NOT_SENT')
    await tx.petAdoptionFollowUp.update({ where: { id: followUpId }, data: { answer: sealed(answer), answeredAt: new Date() } })
  }, ['The shelter has answered you', 'Open the app to read it.'])

/* ---------- It does not work out ---------- */

const mustComeBack = (row: ApplicationRow) => {
  if (!row.returnAskedAt || row.returnedAt) throw ApiError.conflict('Nobody asked to give this animal back.', 'NO_RETURN')
}
const change = (id: string, data: object) => ({ where: { id }, data })

export const askReturn = (customerId: string, id: string, reason: string): Promise<ApplicationDto> =>
  step(id, { customerId }, async (tx, row) => {
    if (row.status !== 'adopted') throw ApiError.conflict('This cannot be done now.', 'INVALID_TRANSITION')
    if (row.returnAskedAt) throw ApiError.conflict('The shelter knows it already.', 'ALREADY_ASKED')
    await tx.petAdoptionApplication.update(change(id, { returnAskedAt: new Date(), returnReason: sealed(reason), returnDay: null, returnNote: '' }))
    await noteListing(tx, row.listingId, { actor: 'customer', actorId: customerId, from: 'adopted', to: 'return_asked' })
  })
/** They found a way, so the animal stays. */
export const stay = (customerId: string, id: string): Promise<ApplicationDto> =>
  step(id, { customerId }, async (tx, row) => {
    mustComeBack(row)
    await tx.petAdoptionApplication.update(change(id, { returnAskedAt: null, returnReason: '', returnDay: null, returnNote: '' }))
    await noteListing(tx, row.listingId, { actor: 'customer', actorId: customerId, from: 'return_asked', to: 'adopted' })
  })
export const planReturn = (providerId: string, id: string, { day, note }: PlanReturn): Promise<ApplicationDto> =>
  step(id, { providerId }, async (tx, row) => {
    mustComeBack(row)
    if (new Date(day) <= new Date()) throw ApiError.validation({ day: 'This time is over. Choose a later one.' })
    await tx.petAdoptionApplication.update(change(id, { returnDay: new Date(day), returnNote: note }))
  }, ['The shelter has a day for the return', 'Open the app to see when.'])

/** The animal is at the shelter again. Its listing becomes a draft with all its history, and the adopter's profile of it is put away. */
export const recordReturn = (providerId: string, actorId: string, id: string, note: string): Promise<ApplicationDto> =>
  step(id, { providerId }, async (tx, row) => {
    mustComeBack(row)
    const { live } = row.listing
    const { species, content, photoHashes, marks, hasPhotoMatch } = live!
    const draft = await tx.petAdoptionVersion.create({ data: { listingId: row.listingId, species, content: content!, photoHashes, marks: marks!, hasPhotoMatch, state: 'draft' } })
    await tx.petAdoptionListing.update({ where: { id: row.listingId }, data: { status: 'draft', approvedId: null, isReserved: false, nextId: draft.id } })
    await tx.petAdoptionApplication.update(change(id, { returnedAt: new Date() }))
    await tx.petProfile.updateMany({ where: { id: row.petId!, ownerId: row.customerId }, data: { isArchived: true } })
    await noteListing(tx, row.listingId, { actor: 'partner', actorId, from: 'adopted', to: 'returned', note })
  }, ['The return is done', 'The shelter has the animal again.'])
