import type { HealthRecordDto, HealthRecordInput, PetDto, PetInput } from '@contracts/pet-care'
import { db } from '@/config/database'
import { env } from '@/config/env'
import { open, seal } from '@/core/settings/secret-box'
import type { PetHealthRecord, PetProfile } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { dateOf, dayOf, today } from './days'
import { nextVaccination } from './pets.rules'

const MAX_PETS = 30
const MAX_RECORDS = 300

const withVaccinations = { health: { where: { kind: 'vaccination' } } } as const

function petDto(row: PetProfile & { health: PetHealthRecord[] }): PetDto {
  const next = nextVaccination(row.health.map(({ title, validUntil }) => ({ title, validUntil: dayOf(validUntil) })), today())
  return {
    id: row.id,
    name: row.name,
    species: row.species as PetDto['species'],
    breed: row.breed,
    sex: row.sex as PetDto['sex'],
    birthDate: dayOf(row.birthDate),
    weightGrams: row.weightGrams,
    size: row.size as PetDto['size'],
    coat: row.coat as PetDto['coat'],
    temperament: row.temperament as PetDto['temperament'],
    behaviourNote: row.behaviourNote,
    neckMm: row.neckMm,
    lengthCm: row.lengthCm,
    microchip: row.microchip,
    photo: row.photo,
    nextVaccination: next,
    // The temperament is always there: the form does not go without it.
    isComplete: next !== null && row.weightGrams !== null,
  }
}

function toRow({ birthDate, ...input }: PetInput) {
  if (birthDate && birthDate > today()) throw ApiError.validation({ birthDate: 'This day has not come yet.' })
  return { ...input, birthDate: dateOf(birthDate) }
}

/** The pet, only for its owner. Someone else's, or one that was removed, is "not found". */
async function ownPet(ownerId: string, id: string) {
  const row = await db.petProfile.findFirst({ where: { id, ownerId, isArchived: false }, include: withVaccinations })
  if (!row) throw ApiError.notFound('Pet')
  return row
}

export const list = async (ownerId: string) =>
  (await db.petProfile.findMany({ where: { ownerId, isArchived: false }, include: withVaccinations, orderBy: { createdAt: 'asc' } })).map(petDto)

export const get = async (ownerId: string, id: string) => petDto(await ownPet(ownerId, id))

export async function add(ownerId: string, input: PetInput) {
  const data = toRow(input)
  if ((await db.petProfile.count({ where: { ownerId, isArchived: false } })) >= MAX_PETS) {
    throw ApiError.conflict(`You can have at most ${MAX_PETS} pets here.`, 'TOO_MANY_PETS')
  }
  return petDto(await db.petProfile.create({ data: { ...data, ownerId }, include: withVaccinations }))
}

export async function update(ownerId: string, id: string, input: PetInput) {
  const data = toRow(input)
  await ownPet(ownerId, id)
  return petDto(await db.petProfile.update({ where: { id }, data, include: withVaccinations }))
}

/** Hides the pet from its owner. The row stays, because bookings point to it. */
export async function remove(ownerId: string, id: string) {
  await ownPet(ownerId, id)
  await db.petProfile.update({ where: { id }, data: { isArchived: true } })
}

/* ---------- Health records ---------- */

function key() {
  if (!env.ENCRYPTION_KEY) throw new ApiError(503, 'Health notes cannot be saved right now.', 'NO_ENCRYPTION_KEY')
  return env.ENCRYPTION_KEY
}

/** Medical words are stored encrypted. An empty text stays empty. */
export const sealed = (text: string) => text && seal(text, key())
export const readSealed = (text: string) => text && open(text, key())

const healthDto = (row: PetHealthRecord & { provider: { name: string } | null }): HealthRecordDto => ({
  id: row.id,
  kind: row.kind as HealthRecordDto['kind'],
  title: row.title,
  vaccine: row.vaccine as HealthRecordDto['vaccine'],
  note: readSealed(row.note),
  batch: row.batch,
  happenedOn: dayOf(row.happenedOn),
  validUntil: dayOf(row.validUntil),
  hasFile: row.filePath !== '',
  writtenBy: row.provider?.name ?? null,
  createdAt: row.createdAt.toISOString(),
})

const withWriter = { provider: { select: { name: true } } } as const

export async function health(ownerId: string, petId: string) {
  await ownPet(ownerId, petId)
  return healthOf(petId)
}

/** Whoever calls this has checked that the reader may see them. */
export async function healthOf(petId: string) {
  const rows = await db.petHealthRecord.findMany({ where: { petId }, include: withWriter, orderBy: { createdAt: 'desc' } })
  return rows.map(healthDto)
}

/** With an id it changes that record. A record that a clinic wrote is not the owner's to change. */
export async function saveHealth(ownerId: string, petId: string, id: string | null, { happenedOn, validUntil, note, ...input }: HealthRecordInput) {
  if (input.kind === 'document') throw ApiError.validation({ kind: 'A paper needs a file, and files cannot be sent yet.' })
  if (happenedOn > today()) throw ApiError.validation({ happenedOn: 'This day has not come yet.' })
  await ownPet(ownerId, petId)
  const data = { ...input, note: sealed(note), happenedOn: dateOf(happenedOn), validUntil: dateOf(validUntil) }
  if (id) {
    const { count } = await db.petHealthRecord.updateMany({ where: { id, petId, providerId: null }, data })
    if (!count) throw ApiError.notFound('Health record')
    return healthDto(await db.petHealthRecord.findUniqueOrThrow({ where: { id }, include: withWriter }))
  }
  if ((await db.petHealthRecord.count({ where: { petId } })) >= MAX_RECORDS) {
    throw ApiError.conflict('This pet has too many health records.', 'TOO_MANY_RECORDS')
  }
  return healthDto(await db.petHealthRecord.create({ data: { ...data, petId }, include: withWriter }))
}

export async function removeHealth(ownerId: string, petId: string, id: string) {
  await ownPet(ownerId, petId)
  const { count } = await db.petHealthRecord.deleteMany({ where: { id, petId, providerId: null } })
  if (!count) throw ApiError.notFound('Health record')
}
