import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { Decision } from '@contracts/accounts'
import {
  documentTypeSchema,
  type DocumentDto,
  type DocumentTypeDto,
  type DocumentTypeInput,
  type DocumentTypeOrder,
  type DocumentTypeUpdate,
  type ListDocuments,
  type OwnDocumentDto,
  type RequiredDocumentDto,
  type UploadDocument,
} from '@contracts/food/documents'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { storageRoot } from '@/core/media/files'
import type { FoodDocument, FoodDocumentType } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { fileLabel, formatOfBytes, formatOfPath, hasExpired, kindWords, missingDetails, partsOf, storedPath, type Owner } from './documents.rules'

/**
 * Papers are private (licences, PAN cards), so they are kept beside the public photos, not among them:
 * nothing under <storage>/private has an address. A file leaves only through `fileOf`, after a sign-in.
 */
const privateRoot = path.join(storageRoot, 'private')

/** The place on disk of a stored path. A path that is not one of ours is "not found". */
function placeOf(filePath: string) {
  const names = partsOf(filePath)
  if (!names) throw ApiError.notFound('Document')
  return path.join(privateRoot, ...names)
}

async function keep(filePath: string, bytes: Uint8Array) {
  const place = placeOf(filePath)
  await mkdir(path.dirname(place), { recursive: true })
  await writeFile(place, bytes)
}

/* ---------- The list of papers that are asked for ---------- */

const toTypeDto = (row: FoodDocumentType): DocumentTypeDto => documentTypeSchema.parse(row)

export const listTypes = async (ownerKind?: string) =>
  (
    await db.foodDocumentType.findMany({
      where: { ownerKind },
      orderBy: [{ ownerKind: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }],
      take: 500,
    })
  ).map(toTypeDto)

export async function createType(staffId: string, input: DocumentTypeInput) {
  const type = await db.foodDocumentType.create({ data: input })
  await recordAudit(staffId, 'food.document_type.create', 'food_document_type', type.id, input)
  return toTypeDto(type)
}

export async function updateType(id: string, staffId: string, input: DocumentTypeUpdate) {
  const { count } = await db.foodDocumentType.updateMany({ where: { id }, data: input })
  if (!count) throw ApiError.notFound('Document type')
  await recordAudit(staffId, 'food.document_type.update', 'food_document_type', id, input)
  return toTypeDto(await db.foodDocumentType.findUniqueOrThrow({ where: { id } }))
}

/** Puts the papers of one list in the order given. */
export async function orderTypes(staffId: string, { ownerKind, ids }: DocumentTypeOrder) {
  await db.$transaction(
    ids.map((id, sortOrder) => db.foodDocumentType.updateMany({ where: { id, ownerKind }, data: { sortOrder } }))
  )
  await recordAudit(staffId, 'food.document_type.order', 'food_document_type', undefined, { ownerKind, ids })
  return listTypes(ownerKind)
}

/** Only a type nobody has sent a paper for can go. Any other is switched off, so its papers keep their name. */
export async function removeType(id: string, staffId: string) {
  const { count } = await db.foodDocumentType.deleteMany({ where: { id, documents: { none: {} } } })
  if (!count) {
    if (!(await db.foodDocumentType.count({ where: { id } }))) throw ApiError.notFound('Document type')
    throw ApiError.conflict('Documents were already sent for this one. Switch it off instead.', 'DOCUMENT_TYPE_IN_USE')
  }
  await recordAudit(staffId, 'food.document_type.delete', 'food_document_type', id)
}

/* ---------- The owner: a restaurant or a driver ---------- */

const toOwnDto = (row: FoodDocument): OwnDocumentDto => ({
  id: row.id,
  fileName: row.fileName,
  fileKind: formatOfPath(row.filePath)?.kind ?? 'image',
  number: row.number,
  expiresOn: row.expiresOn?.toISOString().slice(0, 10) ?? null,
  status: row.status as OwnDocumentDto['status'],
  rejectionReason: row.rejectionReason,
  uploadedAt: row.uploadedAt.toISOString(),
})

/** Everything that is asked of this owner, each with what they sent for it. */
export async function listRequired(owner: Owner): Promise<RequiredDocumentDto[]> {
  const [types, sent] = await Promise.all([
    db.foodDocumentType.findMany({
      where: { ownerKind: owner.kind, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
    db.foodDocument.findMany({ where: { ownerKind: owner.kind, ownerId: owner.id } }),
  ])
  return types.map((type) => {
    const document = sent.find((row) => row.typeId === type.id)
    const { name, description, isRequired, allowedKinds, askNumber, numberLabel, askExpiry } = toTypeDto(type)
    return {
      typeId: type.id,
      name,
      description,
      isRequired,
      allowedKinds,
      askNumber,
      numberLabel,
      askExpiry,
      document: document ? toOwnDto(document) : null,
    }
  })
}

/** The models here have no database link to restaurants and accounts, so this is where an owner is checked. */
const ownerExists = ({ kind, id }: Owner) =>
  kind === 'restaurant' ? db.foodRestaurant.count({ where: { id } }) : db.account.count({ where: { id, role: 'driver' } })

/** Keeps a paper. Sending one for the same type again replaces it, and it waits for review again. */
export async function upload(owner: Owner, input: UploadDocument, file: { buffer: Uint8Array; originalname: string }) {
  const type = await db.foodDocumentType.findFirst({ where: { id: input.typeId, ownerKind: owner.kind, isActive: true } })
  if (!type) throw ApiError.validation({ typeId: 'Choose a document from the list.' })
  const format = formatOfBytes(file.buffer)
  if (!format || !type.allowedKinds.includes(format.kind)) {
    throw ApiError.validation({ file: `Send ${kindWords(type.allowedKinds)}.` })
  }
  const missing = missingDetails(type, input)
  if (Object.keys(missing).length) throw ApiError.validation(missing)
  if (input.expiresOn && hasExpired(input.expiresOn, new Date())) {
    throw ApiError.validation({ expiresOn: 'This document has expired.' })
  }
  if (!(await ownerExists(owner))) throw ApiError.notFound(owner.kind === 'restaurant' ? 'Restaurant' : 'Driver')

  const whose = { ownerKind: owner.kind, ownerId: owner.id, typeId: type.id }
  const before = await db.foodDocument.findUnique({ where: { ownerKind_ownerId_typeId: whose } })
  const filePath = storedPath(owner, type.id, file.buffer, format.extension)
  await keep(filePath, file.buffer)
  const data = {
    filePath,
    fileName: fileLabel(file.originalname),
    number: input.number,
    expiresOn: input.expiresOn ? new Date(input.expiresOn) : null,
    status: 'pending',
    rejectionReason: '',
    reviewedBy: null,
    reviewedAt: null,
    uploadedAt: new Date(),
  }
  const row = await db.foodDocument.upsert({
    where: { ownerKind_ownerId_typeId: whose },
    create: { ...whose, ...data },
    update: data,
  })
  // A replaced paper is as private as a new one, so its file does not stay behind.
  if (before && before.filePath !== filePath) await rm(placeOf(before.filePath), { force: true }).catch(() => undefined)
  return toOwnDto(row)
}

/**
 * Where a paper's file is, to send it. With an owner it must be theirs: someone else's is "not found",
 * the same answer as for a paper that does not exist.
 */
export async function fileOf(id: string, owner?: Owner) {
  const row = await db.foodDocument.findFirst({
    where: { id, ...(owner ? { ownerKind: owner.kind, ownerId: owner.id } : {}) },
  })
  const format = row && formatOfPath(row.filePath)
  if (!format) throw ApiError.notFound('Document')
  return { place: placeOf(row.filePath), contentType: format.contentType }
}

/* ---------- Admin ---------- */

/** An admin sends a paper for a restaurant. It waits for review like one the owner sent. */
export async function uploadAsAdmin(staffId: string, restaurantId: string, input: UploadDocument, file: Parameters<typeof upload>[2]) {
  const document = await upload({ kind: 'restaurant', id: restaurantId }, input, file)
  await recordAudit(staffId, 'food.document.upload', 'food_document', document.id, { restaurantId, typeId: input.typeId })
  return document
}

/** Removes the files of papers whose rows are already gone. A file that is missing is no problem. */
export const removeFiles = (filePaths: string[]) =>
  Promise.all(filePaths.map(async (filePath) => rm(placeOf(filePath), { force: true }).catch(() => undefined)))

type Sent = FoodDocument & { type: FoodDocumentType }

/** Adds whose paper each one is. Restaurants and driver accounts are read here because no database link exists. */
async function withOwners(rows: Sent[]): Promise<DocumentDto[]> {
  const idsOf = (kind: string) => [...new Set(rows.filter((row) => row.ownerKind === kind).map((row) => row.ownerId))]
  const named = { id: true, name: true, phone: true } as const
  const [restaurants, drivers] = await Promise.all([
    db.foodRestaurant.findMany({ where: { id: { in: idsOf('restaurant') } }, select: named }),
    db.account.findMany({ where: { id: { in: idsOf('driver') }, role: 'driver' }, select: named }),
  ])
  const owners = new Map<string, { name: string; phone: string }>([
    ...restaurants.map((owner) => [`restaurant:${owner.id}`, owner] as const),
    ...drivers.map((owner) => [`driver:${owner.id}`, owner] as const),
  ])
  return rows.map((row) => {
    const owner = owners.get(`${row.ownerKind}:${row.ownerId}`)
    return {
      ...toOwnDto(row),
      typeId: row.typeId,
      typeName: row.type.name,
      ownerKind: row.ownerKind as DocumentDto['ownerKind'],
      ownerId: row.ownerId,
      ownerName: owner?.name ?? '',
      ownerPhone: owner?.phone ?? '',
      reviewedBy: row.reviewedBy,
      reviewedAt: row.reviewedAt?.toISOString() ?? null,
    }
  })
}

export async function listAll({ ownerKind, status, restaurantId, driverId }: ListDocuments) {
  const rows = await db.foodDocument.findMany({
    where: {
      status,
      AND: [
        ownerKind ? { ownerKind } : {},
        restaurantId ? { ownerKind: 'restaurant', ownerId: restaurantId } : {},
        driverId ? { ownerKind: 'driver', ownerId: driverId } : {},
      ],
    },
    include: { type: true },
    orderBy: { uploadedAt: 'desc' },
    take: 500,
  })
  return withOwners(rows)
}

/**
 * Approves a paper, or rejects it with a reason its owner will see.
 * `seenUploadedAt` is the upload the admin looked at: if the owner has sent the paper again since,
 * the answer would be about a file the admin never saw, so it is refused.
 */
export async function decide(id: string, staffId: string, answer: Decision, seenUploadedAt?: string) {
  const isApproved = answer.decision === 'approve'
  const rejectionReason = isApproved ? '' : answer.reason
  const { count } = await db.foodDocument.updateMany({
    where: { id, ...(seenUploadedAt ? { uploadedAt: new Date(seenUploadedAt) } : {}) },
    data: { status: isApproved ? 'approved' : 'rejected', rejectionReason, reviewedBy: staffId, reviewedAt: new Date() },
  })
  if (!count) {
    if (!(await db.foodDocument.count({ where: { id } }))) throw ApiError.notFound('Document')
    throw ApiError.conflict('This document was sent again. Look at the new file first.', 'DOCUMENT_REPLACED')
  }
  await recordAudit(staffId, `food.document.${answer.decision}`, 'food_document', id, { rejectionReason })
  const row = await db.foodDocument.findUniqueOrThrow({ where: { id }, include: { type: true } })
  return (await withOwners([row]))[0]!
}
