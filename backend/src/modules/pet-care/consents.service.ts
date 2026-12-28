import type { ConsentDto } from '@contracts/pet-care'
import { db } from '@/config/database'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { plusMinutes } from './days'
import * as pets from './pets.service'

const DAY = 24 * 60

/** Lets a provider read the health records until then. An older consent is never made shorter by a new booking. */
export async function allow(client: Prisma.TransactionClient, petId: string, providerId: string, endsAt: Date) {
  const key = { petId_providerId: { petId, providerId } }
  const before = await client.petConsent.findUnique({ where: key })
  if (before && before.endsAt > endsAt) return
  await client.petConsent.upsert({ where: key, create: { petId, providerId, endsAt }, update: { endsAt, grantedAt: new Date() } })
}

export const mayRead = async (petId: string, providerId: string) =>
  (await db.petConsent.count({ where: { petId, providerId, endsAt: { gt: new Date() } } })) > 0

/** The partners that may read the records of this pet now. */
export async function list(ownerId: string, petId: string): Promise<ConsentDto[]> {
  await pets.get(ownerId, petId)
  const rows = await db.petConsent.findMany({
    where: { petId, endsAt: { gt: new Date() } }, include: { provider: { select: { id: true, name: true } } }, orderBy: { grantedAt: 'desc' },
  })
  return rows.map(({ provider: { id, name }, grantedAt, endsAt }) => ({
    provider: { id, name }, grantedAt: grantedAt.toISOString(), endsAt: endsAt.toISOString(),
  }))
}

export async function grant(ownerId: string, petId: string, { providerId, days }: { providerId: string; days: number }) {
  await pets.get(ownerId, petId)
  if (!(await db.petProvider.count({ where: { id: providerId, isActive: true } }))) throw ApiError.notFound('Partner')
  await allow(db, petId, providerId, plusMinutes(new Date(), days * DAY))
  return list(ownerId, petId)
}

/** Takes the consent back at once. */
export async function revoke(ownerId: string, petId: string, providerId: string) {
  await pets.get(ownerId, petId)
  await db.petConsent.updateMany({ where: { petId, providerId, endsAt: { gt: new Date() } }, data: { endsAt: new Date() } })
  return list(ownerId, petId)
}
