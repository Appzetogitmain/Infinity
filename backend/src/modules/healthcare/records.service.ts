import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { RequestHandler, Response } from 'express'
import { z } from 'zod'
import { recordInputSchema, recordKinds, type OwnRecordDto, type RecordDto, type RecordInput } from '@contracts/healthcare'
import { db } from '@/config/database'
import { env } from '@/config/env'
import { storageRoot } from '@/core/media/files'
import { open, seal } from '@/core/settings/secret-box'
import type { HealthRecord, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { find, ofCustomer, ofPlace } from './appointments.view'
import { recordsAreOn } from './features'

/**
 * Medical records that a customer adds. The file and its name are encrypted, only the customer and the clinics they
 * chose can open one, admins cannot, and everything is in the log of the record, which the customer can read.
 */

const DAY = 86_400_000
const LINK_LIFE = 2 * 60_000
const MAX_RECORDS = 200
/** How long after the appointment a clinic can still read what was shared. */
const SHARE_DAYS = 7
const readable = ['requested', 'confirmed', 'arrived', 'completed']

/** Every route of the records is "not found" while they are switched off. */
export const whileRecordsAreOn: RequestHandler = async (_req, _res, next) => {
  if (!(await recordsAreOn())) throw ApiError.notFound('Page')
  next()
}

export function secret() {
  if (!env.ENCRYPTION_KEY) throw new ApiError(503, 'Medical data cannot be kept safely now.', 'NO_ENCRYPTION_KEY')
  return env.ENCRYPTION_KEY
}
/** Beside the public photos, not among them: nothing in here has an address. */
const folder = path.join(storageRoot, 'private', 'healthcare-records')
const placeOf = (id: string) => path.join(folder, z.uuid().parse(id))

const formats = [
  { contentType: 'image/jpeg', start: 'ffd8ff' },
  { contentType: 'image/png', start: '89504e470d0a1a0a' },
  { contentType: 'application/pdf', start: '255044462d' },
] as const
/** What the first bytes say the file is. Its name and type can say anything. */
export const typeOfBytes = (bytes: Buffer) => formats.find(({ start }) => bytes.toString('hex', 0, start.length / 2) === start)?.contentType

const detailsSchema = recordInputSchema.omit({ consent: true }).extend({ kind: z.enum(recordKinds) })
const toRecord = (row: HealthRecord): RecordDto => ({
  id: row.id,
  ...detailsSchema.parse(JSON.parse(open(row.details, secret()))),
  contentType: row.contentType,
  sizeBytes: row.sizeBytes,
  createdAt: row.createdAt.toISOString(),
})

type Action = 'add' | 'share' | 'unshare' | 'open' | 'delete'
const log = (tx: Prisma.TransactionClient, recordId: string, action: Action, actorId: string, placeName = '') =>
  tx.healthRecordLog.create({ data: { recordId, action, actorId, placeName } })

/* ---------- The customer ---------- */

async function own(customerId: string, id: string) {
  const row = await db.healthRecord.findFirst({ where: { id, customerId } })
  if (!row) throw ApiError.notFound('Record')
  return row
}

export async function addRecord(customerId: string, input: RecordInput, bytes: Buffer | undefined): Promise<RecordDto> {
  const contentType = bytes && typeOfBytes(bytes)
  if (!contentType) throw ApiError.validation({ file: 'Choose a JPG or PNG photo or a PDF.' })
  if ((await db.healthRecord.count({ where: { customerId } })) >= MAX_RECORDS) throw ApiError.conflict('You have many records. Please delete one first.', 'TOO_MANY_RECORDS')
  const id = randomUUID()
  const place = placeOf(id)
  const sealed = seal(bytes.toString('base64'), secret())
  await mkdir(folder, { recursive: true })
  await writeFile(place, sealed, { flag: 'wx' })
  try {
    return await db.$transaction(async (tx) => {
      const row = await tx.healthRecord.create({
        data: { id, customerId, details: seal(JSON.stringify(detailsSchema.parse(input)), secret()), contentType, sizeBytes: bytes.length, consentAt: new Date() },
      })
      await log(tx, id, 'add', customerId)
      return toRecord(row)
    })
  } catch (error) {
    await rm(place, { force: true })
    throw error
  }
}

export async function listRecords(customerId: string): Promise<OwnRecordDto[]> {
  const rows = await db.healthRecord.findMany({
    where: { customerId },
    include: {
      shares: {
        where: { until: { gt: new Date() }, appointment: { order: { status: { in: readable } } } },
        include: { appointment: { select: { number: true, place: { select: { name: true } } } } },
      },
    },
    orderBy: { createdAt: 'desc' },
  })
  return rows.map(({ shares, ...row }) => ({
    ...toRecord(row),
    shares: shares.map(({ appointmentId, appointment, until }) => ({ appointmentId, number: appointment.number, placeName: appointment.place.name, until: until.toISOString() })),
  }))
}

export async function shareRecord(customerId: string, id: string, appointmentId: string) {
  await own(customerId, id)
  const { order, endAt, place } = await find(ofCustomer(customerId), appointmentId)
  const until = new Date(endAt.getTime() + SHARE_DAYS * DAY)
  if (!readable.includes(order.status) || until <= new Date()) throw ApiError.conflict('This appointment is over. Choose another one.', 'NOT_ALLOWED')
  await db.$transaction(async (tx) => {
    const key = { recordId: id, appointmentId }
    await tx.healthRecordShare.upsert({ where: { recordId_appointmentId: key }, create: { ...key, until }, update: { until } })
    await log(tx, id, 'share', customerId, place.name)
  })
}

export async function unshareRecord(customerId: string, id: string, appointmentId: string) {
  await own(customerId, id)
  const { place } = await find(ofCustomer(customerId), appointmentId)
  await db.$transaction(async (tx) => {
    const { count } = await tx.healthRecordShare.deleteMany({ where: { recordId: id, appointmentId } })
    if (count) await log(tx, id, 'unshare', customerId, place.name)
  })
}

/** Deletes the file too. Only the log stays, and it does not say what the record was. */
export async function deleteRecord(customerId: string, id: string) {
  await own(customerId, id)
  await rm(placeOf(id), { force: true })
  await db.$transaction(async (tx) => {
    await log(tx, id, 'delete', customerId)
    await tx.healthRecord.delete({ where: { id } })
  })
}

export async function recordLog(customerId: string, id: string) {
  await own(customerId, id)
  const rows = await db.healthRecordLog.findMany({ where: { recordId: id }, orderBy: { createdAt: 'desc' }, take: 200 })
  return rows.map(({ action, actorId, placeName, createdAt }) => ({
    action, by: actorId === customerId ? 'You' : placeName, place: action === 'open' ? '' : placeName, at: createdAt.toISOString(),
  }))
}

/* ---------- The clinic ---------- */

const sharedWith = (placeId: string, orderId: string): Prisma.HealthRecordWhereInput => ({
  shares: { some: { appointmentId: orderId, until: { gt: new Date() }, appointment: { placeId, order: { status: { in: readable } } } } },
})

export async function sharedRecords(placeId: string, orderId: string): Promise<RecordDto[]> {
  await find(ofPlace(placeId), orderId)
  return (await db.healthRecord.findMany({ where: sharedWith(placeId, orderId), orderBy: { createdAt: 'desc' } })).map(toRecord)
}

/* ---------- Opening a file ---------- */

const linkSchema = z.object({ record: z.uuid(), expires: z.number() })
/** Part of an address that only we can make and that is soon over. */
export const sealLink = (what: object) => Buffer.from(seal(JSON.stringify({ ...what, expires: Date.now() + LINK_LIFE }), secret())).toString('base64url')

/** The viewer of a phone cannot sign in, so it gets a link that only we can make and that is soon over. */
async function linkTo(recordId: string, actorId: string, placeName = '') {
  await log(db, recordId, 'open', actorId, placeName)
  return { path: `/healthcare/records/file/${sealLink({ record: recordId })}` }
}
export const openAsCustomer = async (customerId: string, id: string) => linkTo((await own(customerId, id)).id, customerId)
export async function openAsClinic(ownerId: string, placeId: string, orderId: string, id: string) {
  const { place } = await find(ofPlace(placeId), orderId)
  if (!(await db.healthRecord.count({ where: { AND: [{ id }, sharedWith(placeId, orderId)] } }))) throw ApiError.notFound('Record')
  return linkTo(id, ownerId, place.name)
}

export function openLink<T extends { expires: number }>(token: string, schema: z.ZodType<T>): T | undefined {
  try {
    const bytes = Buffer.from(token, 'base64url')
    // Reading base64 ignores letters that do not fit, so a changed link could still open.
    if (bytes.toString('base64url') !== token) return undefined
    const link = schema.parse(JSON.parse(open(bytes.toString(), secret())))
    return link.expires > Date.now() ? link : undefined
  } catch {
    return undefined
  }
}

export async function sendRecord(res: Response, token: string) {
  const id = openLink(token, linkSchema)?.record
  const row = id ? await db.healthRecord.findUnique({ where: { id } }) : null
  if (!row) throw ApiError.notFound('Record')
  const bytes = Buffer.from(open(await readFile(placeOf(row.id), 'utf8'), secret()), 'base64')
  // Nothing on the way may keep a copy, and the address does not go to another site.
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Content-Disposition', 'inline')
  res.type(row.contentType).send(bytes)
}
