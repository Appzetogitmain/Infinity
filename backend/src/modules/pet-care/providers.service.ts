import { needsRegistration, needsVet, registeredWorks } from '@contracts/pet-care'
import type { AdminProviderDto, DecideProvider } from '@contracts/pet-care/admin'
import type { DocumentDto, DocumentKind, OwnedProviderDto, ProviderInput } from '@contracts/pet-care/partner'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { PetProvider, PetProviderDocument } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { dateOf, dayOf, today } from './days'
import { removePaper, savePaper } from './files'
import { approvalProblem, isExpired, isRequired, needsNewApproval } from './providers.rules'

const MAX_PROVIDERS = 10

export function ownedDto(row: PetProvider): OwnedProviderDto {
  return {
    id: row.id,
    works: row.works as OwnedProviderDto['works'],
    name: row.name,
    about: row.about,
    ownerName: row.ownerName,
    phone: row.phone,
    addressLine: row.addressLine,
    area: row.area,
    city: row.city,
    state: row.state,
    pincode: row.pincode,
    location: { latitude: row.latitude, longitude: row.longitude },
    image: row.image,
    photos: row.photos,
    species: row.species as OwnedProviderDto['species'],
    concerns: row.concerns as OwnedProviderDto['concerns'],
    languages: row.languages,
    vetName: row.vetName,
    registrationNumber: row.registrationNumber,
    registrationUntil: dayOf(row.registrationUntil),
    homeRadiusKm: row.homeRadiusKm,
    homeFeePaise: row.homeFeePaise,
    visitFeePaise: row.visitFeePaise,
    emergencyPhone: row.emergencyPhone,
    capacity: row.capacity,
    takesAggressive: row.takesAggressive,
    approvalStatus: row.approvalStatus as OwnedProviderDto['approvalStatus'],
    rejectionReason: row.rejectionReason,
    isActive: row.isActive,
    isAccepting: row.isAccepting,
    pauseReason: row.pausedAt ? row.pauseReason : '',
    commissionBps: row.commissionBps,
    rating: row.ratingCount ? Math.round((row.ratingSum / row.ratingCount) * 10) / 10 : 0,
    ratingCount: row.ratingCount,
    requestedAt: row.requestedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  }
}

const documentDto = (row: PetProviderDocument): DocumentDto => ({
  id: row.id, kind: row.kind as DocumentKind, fileName: row.fileName, uploadedAt: row.uploadedAt.toISOString(),
})

/* ---------- The partner ---------- */

/** The provider, only for its owner. Someone else's is "not found". */
export async function ownProvider(ownerId: string, id: string) {
  const row = await db.petProvider.findFirst({ where: { id, ownerId } })
  if (!row) throw ApiError.notFound('Business')
  return row
}

export const listOwn = async (ownerId: string) =>
  (await db.petProvider.findMany({ where: { ownerId }, orderBy: { createdAt: 'asc' } })).map(ownedDto)

/** Only a vet has illnesses to be found by, and only some work has a registration. */
function toRow({ location, ...input }: ProviderInput) {
  const isRegistered = needsRegistration(input.works)
  if (isRegistered && isExpired(input, today())) throw ApiError.validation({ registrationUntil: 'This registration has ended.' })
  return {
    ...input,
    ...location,
    ...(needsVet(input.works) ? {} : { vetName: '' }),
    ...(isRegistered ? {} : { registrationNumber: '' }),
    ...(input.works.includes('veterinary') ? {} : { concerns: [] }),
    takesAggressive: input.takesAggressive && input.works.includes('training'),
    registrationUntil: isRegistered ? dateOf(input.registrationUntil) : null,
  }
}

/** Hidden until an admin has looked. `requestedAt` changes each time, so an answer to the older version is refused. */
const askAgain = () => ({ approvalStatus: 'pending', rejectionReason: '', isActive: false, requestedAt: new Date() })

export async function register(ownerId: string, input: ProviderInput) {
  const data = toRow(input)
  if ((await db.petProvider.count({ where: { ownerId } })) >= MAX_PROVIDERS) {
    throw ApiError.conflict(`One login can have at most ${MAX_PROVIDERS} businesses.`, 'TOO_MANY_PROVIDERS')
  }
  return ownedDto(await db.petProvider.create({ data: { ...data, ownerId } }))
}

export async function updateOwn(ownerId: string, id: string, input: ProviderInput) {
  const data = toRow(input)
  const before = ownedDto(await ownProvider(ownerId, id))
  const after = { ...input, ...data, registrationUntil: dayOf(data.registrationUntil) }
  const waits = before.approvalStatus !== 'approved' || needsNewApproval(before, after)
  return ownedDto(await db.petProvider.update({ where: { id }, data: { ...data, ...(waits ? askAgain() : {}) } }))
}

export const setAccepting = async (id: string, isAccepting: boolean) =>
  ownedDto(await db.petProvider.update({ where: { id }, data: { isAccepting } }))

/* ---------- Papers ---------- */

export const documents = async (providerId: string) =>
  (await db.petProviderDocument.findMany({ where: { providerId }, orderBy: { uploadedAt: 'asc' } })).map(documentDto)

/** Sends a paper, or replaces the one of that kind. A new paper that the approval stands on has to be looked at again. */
export async function sendDocument(providerId: string, kind: DocumentKind, file: Parameters<typeof savePaper>[2]) {
  const provider = await db.petProvider.findUnique({ where: { id: providerId } })
  if (!provider) throw ApiError.notFound('Business')
  const whose = { providerId, kind }
  const before = await db.petProviderDocument.findUnique({ where: { providerId_kind: whose } })
  const data = { ...(await savePaper(providerId, kind, file)), uploadedAt: new Date() }
  const waits = provider.approvalStatus !== 'approved' || isRequired(provider.works, kind)
  const [row] = await db.$transaction([
    db.petProviderDocument.upsert({ where: { providerId_kind: whose }, create: { ...whose, ...data }, update: data }),
    ...(waits ? [db.petProvider.update({ where: { id: providerId }, data: askAgain() })] : []),
  ])
  if (before && before.filePath !== data.filePath) await removePaper(before.filePath)
  return documentDto(row)
}

/** Where a paper is, to send it to an admin. */
export async function documentFile(id: string) {
  const row = await db.petProviderDocument.findUnique({ where: { id } })
  if (!row) throw ApiError.notFound('Document')
  return row.filePath
}

/* ---------- Admin ---------- */

function adminDto(row: PetProvider & { documents: PetProviderDocument[] }): AdminProviderDto {
  const provider = ownedDto(row)
  return { ...provider, documents: row.documents.map(documentDto), isExpired: isExpired(provider, today()) }
}

export const listAll = async (approvalStatus?: string) =>
  (
    await db.petProvider.findMany({
      where: approvalStatus ? { approvalStatus } : {}, include: { documents: true }, orderBy: { requestedAt: 'desc' }, take: 2000,
    })
  ).map(adminDto)

/** An admin adds a paper for a partner whose phone cannot send files. It is looked at like one the partner sent. */
export async function sendDocumentFor(staffId: string, id: string, kind: DocumentKind, file: Parameters<typeof savePaper>[2]) {
  const document = await sendDocument(id, kind, file)
  await recordAudit(staffId, 'pet-care.provider.document', 'pet_provider', id, { kind })
  return document
}

async function forAdmin(id: string) {
  const row = await db.petProvider.findUnique({ where: { id }, include: { documents: true } })
  if (!row) throw ApiError.notFound('Business')
  return adminDto(row)
}

/** Approves a partner, or rejects one with a reason they will read. An approved one is switched off instead of rejected. */
export async function decide(id: string, staffId: string, answer: DecideProvider) {
  const isApproved = answer.decision === 'approve'
  const reason = answer.decision === 'reject' ? answer.reason : ''
  const provider = await forAdmin(id)
  const problem = isApproved ? approvalProblem(provider, provider.documents.map(({ kind }) => kind), today()) : ''
  if (problem) throw ApiError.conflict(problem, 'NOT_READY')
  const { count } = await db.petProvider.updateMany({
    where: { id, requestedAt: new Date(answer.requestedAt), approvalStatus: { in: isApproved ? ['pending', 'rejected'] : ['pending'] } },
    data: { approvalStatus: isApproved ? 'approved' : 'rejected', rejectionReason: reason, isActive: isApproved },
  })
  if (!count) throw ApiError.conflict('This registration was changed or answered since you opened it. Look at it again.', 'CHANGED')
  await recordAudit(staffId, `pet-care.provider.${answer.decision}`, 'pet_provider', id, { reason })
  return forAdmin(id)
}

/** Shows an approved partner to customers, or hides it. */
export async function setActive(id: string, staffId: string, isActive: boolean) {
  const { count } = await db.petProvider.updateMany({ where: { id, approvalStatus: 'approved' }, data: { isActive } })
  const provider = await forAdmin(id)
  if (!count) throw ApiError.conflict('Approve this partner first.', 'NOT_APPROVED')
  await recordAudit(staffId, 'pet-care.provider.active', 'pet_provider', id, { isActive })
  return provider
}

/** For new bookings only. Each booking keeps the rate it was made with. */
export async function setCommission(id: string, staffId: string, commissionBps: number) {
  const before = await forAdmin(id)
  await db.petProvider.update({ where: { id }, data: { commissionBps } })
  await recordAudit(staffId, 'pet-care.provider.commission', 'pet_provider', id, { before: before.commissionBps, after: commissionBps })
  return forAdmin(id)
}

/** Hides a partner while our team looks at a complaint, or shows it again with an empty reason. Work that was taken goes on. */
export async function setPaused(id: string, staffId: string, reason: string) {
  await forAdmin(id)
  await db.petProvider.update({ where: { id }, data: { pausedAt: reason ? new Date() : null, pauseReason: reason } })
  await recordAudit(staffId, 'pet-care.provider.pause', 'pet_provider', id, { reason })
  return forAdmin(id)
}

/** Partners that customers see. One that is paused, or whose registration ended, is not among them. */
export const visible = () => ({
  isActive: true, pausedAt: null, OR: [{ NOT: { works: { hasSome: [...registeredWorks] } } }, { registrationUntil: { gte: dateOf(today())! } }],
})
