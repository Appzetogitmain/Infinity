import type { z } from 'zod'
import type { MessageDto, openTicketSchema, raiseSosSchema, SosDto, TicketDto } from '@contracts/mobility'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { Prisma, TaxiSos } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'

type Person = { id: string; role: string }
const MAX_CONTACTS = 5
const MAX_OPEN_TICKETS = 5
const unknown = { name: '', phone: '', role: '' }

async function peopleById(ids: string[]) {
  const rows = await db.account.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, phone: true, role: true } })
  return new Map(rows.map(({ id, ...person }) => [id, person]))
}

/** A ride of this person, as the customer or as the driver. */
const isPartOf = (accountId: string): Prisma.TaxiRideWhereInput => ({
  OR: [{ order: { customerId: accountId } }, { driverId: accountId }],
})
async function checkRide(accountId: string, rideId: string | null) {
  if (!rideId) return
  if (!(await db.taxiRide.findFirst({ where: { orderId: rideId, ...isPartOf(accountId) } }))) throw ApiError.notFound('Ride')
}

/* ---------- Chat of a ride ---------- */

export async function messagesOf(rideId: string, viewer: Person | null): Promise<MessageDto[]> {
  if (viewer) await checkRide(viewer.id, rideId)
  const rows = await db.taxiMessage.findMany({ where: { orderId: rideId }, orderBy: { createdAt: 'desc' }, take: 200 })
  const people = await peopleById(rows.map((row) => row.senderId))
  return rows.reverse().map(({ id, senderId, text, createdAt }) => ({
    id, text, isMine: senderId === viewer?.id, sender: people.get(senderId)?.name ?? '', createdAt: createdAt.toISOString(),
  }))
}

/** Open from the moment a driver accepts until the ride ends. */
export async function sendMessage(sender: Person, rideId: string, text: string) {
  const ride = await db.taxiRide.findFirst({
    where: {
      orderId: rideId, ...isPartOf(sender.id), liveDriverId: { not: null },
      order: { status: { in: ['accepted', 'arriving', 'started', 'arrived'] } },
    },
  })
  if (!ride) throw ApiError.conflict('This chat is closed.', 'CHAT_CLOSED')
  await db.taxiMessage.create({ data: { orderId: rideId, senderId: sender.id, text } })
  return messagesOf(rideId, sender)
}

/* ---------- Emergency ---------- */

export const listContacts = (accountId: string) =>
  db.taxiContact.findMany({ where: { accountId }, select: { id: true, name: true, phone: true }, orderBy: { createdAt: 'asc' } })

export async function addContact(accountId: string, { name, phone }: { name: string; phone: string }) {
  const where = { accountId_phone: { accountId, phone } }
  const isNew = !(await db.taxiContact.findUnique({ where }))
  if (isNew && (await db.taxiContact.count({ where: { accountId } })) >= MAX_CONTACTS) {
    throw ApiError.conflict(`You can save ${MAX_CONTACTS} people.`, 'TOO_MANY_CONTACTS')
  }
  await db.taxiContact.upsert({ where, create: { accountId, name, phone }, update: { name } })
  return listContacts(accountId)
}
export async function removeContact(accountId: string, id: string) {
  await db.taxiContact.deleteMany({ where: { id, accountId } })
  return listContacts(accountId)
}

async function sosDtos(rows: TaxiSos[]): Promise<SosDto[]> {
  const ids = rows.map((row) => row.accountId)
  const [people, contacts] = await Promise.all([peopleById(ids), db.taxiContact.findMany({ where: { accountId: { in: ids } } })])
  return rows.map((row) => ({
    id: row.id,
    status: row.status as SosDto['status'],
    person: people.get(row.accountId) ?? unknown,
    rideId: row.orderId,
    location: row.latitude === null || row.longitude === null ? null : { latitude: row.latitude, longitude: row.longitude },
    contacts: contacts.filter((one) => one.accountId === row.accountId).map(({ name, phone }) => ({ name, phone })),
    note: row.note,
    createdAt: row.createdAt.toISOString(),
  }))
}

/** Pressing again while an alert is open only updates the place, so our team sees one alert. */
export async function raiseSos(accountId: string, { rideId, location }: z.infer<typeof raiseSosSchema>) {
  await checkRide(accountId, rideId)
  const place = location ? { latitude: location.latitude, longitude: location.longitude } : {}
  const row = await db.taxiSos.upsert({
    where: { openFor: accountId },
    create: { accountId, openFor: accountId, orderId: rideId, ...place },
    update: { ...place, ...(rideId ? { orderId: rideId } : {}) },
  })
  return (await sosDtos([row]))[0]!
}

export const listSos = async () =>
  sosDtos(await db.taxiSos.findMany({ orderBy: [{ openFor: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }], take: 200 }))

export async function handleSos(staffId: string, id: string, { status, note }: { status: 'acknowledged' | 'resolved'; note: string }) {
  const isDone = status === 'resolved'
  const { count } = await db.taxiSos.updateMany({
    where: { id, status: { not: 'resolved' } },
    data: { status, note, handledBy: staffId, ...(isDone ? { openFor: null, resolvedAt: new Date() } : {}) },
  })
  if (!count) throw ApiError.conflict('This alert is already closed.', 'ALREADY_RESOLVED')
  await recordAudit(staffId, `mobility.sos.${status}`, 'taxi_sos', id)
  return (await sosDtos([await db.taxiSos.findUniqueOrThrow({ where: { id } })]))[0]!
}

/* ---------- Tickets ---------- */

const withMessages = { messages: { orderBy: { createdAt: 'asc' } } } satisfies Prisma.TaxiTicketInclude
type TicketRow = Prisma.TaxiTicketGetPayload<{ include: typeof withMessages }>

async function ticketDtos(rows: TicketRow[]): Promise<TicketDto[]> {
  const people = await peopleById(rows.map((row) => row.accountId))
  return rows.map((row) => ({
    id: row.id,
    category: row.category,
    status: row.status as TicketDto['status'],
    rideId: row.orderId,
    person: people.get(row.accountId) ?? unknown,
    messages: row.messages.map(({ id, isStaff, text, createdAt }) => ({ id, isStaff, text, createdAt: createdAt.toISOString() })),
    createdAt: row.createdAt.toISOString(),
  }))
}

/** All tickets for our team, or those of one person. */
export const listTickets = async (accountId?: string) =>
  ticketDtos(
    await db.taxiTicket.findMany({
      where: accountId ? { accountId } : {}, include: withMessages, orderBy: { updatedAt: 'desc' }, take: 200,
    })
  )

export async function openTicket(accountId: string, { category, rideId, text }: z.infer<typeof openTicketSchema>) {
  await checkRide(accountId, rideId)
  if ((await db.taxiTicket.count({ where: { accountId, status: { not: 'closed' } } })) >= MAX_OPEN_TICKETS) {
    throw ApiError.conflict('Please wait for an answer to your open questions.', 'TOO_MANY_TICKETS')
  }
  const row = await db.taxiTicket.create({
    data: { accountId, category, orderId: rideId, messages: { create: { authorId: accountId, text } } },
    include: withMessages,
  })
  return (await ticketDtos([row]))[0]!
}

type Answer = { text: string; status?: TicketDto['status'] | undefined }
/** An answer of the person opens a closed ticket again. */
export async function answerTicket(author: { id: string; isStaff: boolean }, id: string, { text, status }: Answer) {
  const row = await db.taxiTicket.findFirst({ where: { id, ...(author.isStaff ? {} : { accountId: author.id }) } })
  if (!row) throw ApiError.notFound('Ticket')
  const saved = await db.taxiTicket.update({
    where: { id },
    data: {
      status: author.isStaff ? (status ?? 'in_progress') : 'open',
      messages: { create: { authorId: author.id, isStaff: author.isStaff, text } },
    },
    include: withMessages,
  })
  if (author.isStaff) await recordAudit(author.id, 'mobility.ticket.answer', 'taxi_ticket', id)
  return (await ticketDtos([saved]))[0]!
}
