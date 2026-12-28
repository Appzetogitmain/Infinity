import type { z } from 'zod'
import type { uploadVetNoteSchema, VetNoteDto } from '@contracts/pet-care/shop'
import { db } from '@/config/database'
import type { PetVetNote } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { dateOf, dayOf, today } from './days'
import { savePaper } from './files'
import * as pets from './pets.service'

/** The note of a vet for a prescription diet. The file is private: only the seller of an order with it and our team open it. */

const MAX_NOTES = 30
export const noteDto = (row: PetVetNote): VetNoteDto => ({ id: row.id, petId: row.petId, vetName: row.vetName, validUntil: dayOf(row.validUntil)!, uploadedAt: row.createdAt.toISOString() })

export async function listNotes(customerId: string, petId: string) {
  await pets.get(customerId, petId)
  return (await db.petVetNote.findMany({ where: { petId }, orderBy: { createdAt: 'desc' }, take: MAX_NOTES })).map(noteDto)
}

export async function addNote(customerId: string, { petId, vetName, validUntil }: z.infer<typeof uploadVetNoteSchema>, file: Parameters<typeof savePaper>[2]) {
  await pets.get(customerId, petId)
  if (validUntil < today()) throw ApiError.validation({ validUntil: 'This note has ended. Ask your vet for a new one.' })
  if ((await db.petVetNote.count({ where: { petId } })) >= MAX_NOTES) throw ApiError.conflict('This pet has too many notes.', 'TOO_MANY_NOTES')
  return noteDto(await db.petVetNote.create({ data: { ...(await savePaper(petId, 'vet_note', file, 'pets')), petId, vetName, validUntil: dateOf(validUntil)! } }))
}

/** The newest note of this pet that is still valid. With an id: only that one. */
export async function validNote(petId: string, id?: string) {
  const [note] = await db.petVetNote.findMany({ where: { petId, validUntil: { gte: dateOf(today())! }, ...(id ? { id } : {}) }, orderBy: { createdAt: 'desc' }, take: 1 })
  return note ?? null
}
