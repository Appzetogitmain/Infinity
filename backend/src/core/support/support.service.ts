import type { AccountRole } from '@contracts/accounts'
import type { Staff } from '@contracts/admin'
import allModules from '@contracts/modules.json'
import type {
  EnquiryInput,
  ListOwnTicketsInput,
  ListTicketsInput,
  OpenTicketInput,
  ReplyInput,
  SupportAuthorKind,
  SupportMessageDto,
  SupportStatus,
  SupportSummaryDto,
  SupportSummaryFilter,
  SupportTicketDetailDto,
  SupportTicketDto,
  UpdateTicketInput,
} from '@contracts/support'
import { db } from '../../config/database'
import { Prisma, type Account, type SupportMessage, type SupportTicket } from '../../generated/prisma/client'
import { ApiError } from '../../utils/ApiError'
import { recordAudit } from '../audit/audit'
import {
  DUPLICATE_WINDOW_MS,
  MAX_OPEN_TICKETS,
  statusAfterReply,
  subjectOf,
  ticketNumber,
  unfinishedStatuses,
} from './support.rules'

/**
 * Help and support for every module: tickets, enquiries, complaints and help with an order.
 *
 * The functions with "Own" are for the apps and always filter by the account, so a ticket of someone else
 * is "not found". The others are for staff and must stay behind the admin session check.
 */

type Row = SupportTicket & { messages: SupportMessage[] }
type Viewer = 'account' | 'staff'
type Assignees = ReadonlyMap<string, string>

const withMessages = { messages: { orderBy: { createdAt: 'asc' } } } as const
const newestFirst = [{ lastMessageAt: 'desc' }, { id: 'desc' }] as const

const toTicket = (row: SupportTicket, assignees?: Assignees): SupportTicketDto => ({
  id: row.id,
  number: row.number,
  kind: row.kind as SupportTicketDto['kind'],
  module: row.module,
  openedBy: { accountId: row.accountId, role: row.role as AccountRole | null, name: row.name, phone: row.phone },
  orderId: row.orderId,
  subjectType: row.subjectType,
  subjectId: row.subjectId,
  topic: row.topic,
  subject: row.subject,
  status: row.status as SupportStatus,
  priority: row.priority as SupportTicketDto['priority'],
  // Without the map (the apps) nobody learns which staff member has the ticket.
  assignee:
    row.assigneeId && assignees?.has(row.assigneeId)
      ? { id: row.assigneeId, name: assignees.get(row.assigneeId) ?? '' }
      : null,
  lastMessageAt: row.lastMessageAt.toISOString(),
  createdAt: row.createdAt.toISOString(),
})

const toMessage = (row: SupportMessage, viewer: Viewer): SupportMessageDto => ({
  id: row.id,
  authorKind: row.authorKind as SupportAuthorKind,
  // The apps do not show the names of staff.
  authorName: row.authorKind === 'staff' && viewer === 'account' ? 'Support' : row.authorName,
  body: row.body,
  photo: row.photo,
  createdAt: row.createdAt.toISOString(),
})

const toDetail = (row: Row, viewer: Viewer, assignees?: Assignees): SupportTicketDetailDto => ({
  ...toTicket(row, assignees),
  messages: row.messages.map((message) => toMessage(message, viewer)),
})

/** The names of the staff who have these tickets. */
async function assigneesOf(rows: SupportTicket[]): Promise<Assignees> {
  const ids = [...new Set(rows.flatMap((row) => row.assigneeId ?? []))]
  if (!ids.length) return new Map()
  const staff = await db.adminUser.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
  return new Map(staff.map((user) => [user.id, user.name]))
}

function checkModule(module: string) {
  if (module && !allModules.some((item) => item.id === module)) {
    throw ApiError.validation({ module: 'Unknown module.' })
  }
}

type NewTicket = Omit<Prisma.SupportTicketUncheckedCreateInput, 'number' | 'messages'>
type NewMessage = Omit<Prisma.SupportMessageUncheckedCreateWithoutTicketInput, 'id' | 'createdAt'>

/** Saves a ticket with its first message. A number that is already used is very rare, so it just tries another. */
async function createTicket(data: NewTicket, first: NewMessage): Promise<Row> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.supportTicket.create({
        data: { ...data, number: ticketNumber(), messages: { create: first } },
        include: withMessages,
      })
    } catch (error) {
      const numberTaken = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
      if (!numberTaken || attempt === 3) throw error
    }
  }
}

/** The same text again a moment later is a double tap or a retry. Answer with the ticket that was made. */
const findDuplicate = (who: { accountId: string } | { accountId: null; phone: string }, subject: string, body: string) =>
  db.supportTicket.findFirst({
    where: {
      ...who,
      subject,
      createdAt: { gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) },
      messages: { some: { body } },
    },
    include: withMessages,
    orderBy: { createdAt: 'desc' },
  })

/* ---------- The apps: a customer, partner or driver ---------- */

export async function openTicket(account: Account, input: OpenTicketInput): Promise<SupportTicketDetailDto> {
  checkModule(input.module)
  let module = input.module
  if (input.orderId) {
    // A customer can only ask about their own order. Which orders a partner or driver took part in is known
    // only to the module, so for them the order only has to exist; nothing of the order is sent back.
    const order = await db.order.findUnique({
      where: { id: input.orderId },
      select: { module: true, customerId: true },
    })
    if (!order || (account.role === 'customer' && order.customerId !== account.id)) {
      throw ApiError.validation({ orderId: 'This order was not found.' })
    }
    module = order.module // the order knows best which module it belongs to
  }

  const duplicate = await findDuplicate({ accountId: account.id }, input.subject, input.message)
  if (duplicate) return toDetail(duplicate, 'account')

  const unfinished = await db.supportTicket.count({
    where: { accountId: account.id, status: { in: unfinishedStatuses } },
  })
  if (unfinished >= MAX_OPEN_TICKETS) {
    throw new ApiError(
      429,
      'You already have many open tickets. Please wait for a reply before opening more.',
      'TOO_MANY_TICKETS'
    )
  }

  const row = await createTicket(
    {
      kind: input.kind,
      module,
      accountId: account.id,
      role: account.role,
      name: account.name,
      phone: account.phone,
      orderId: input.orderId,
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      topic: input.topic,
      subject: input.subject,
    },
    {
      authorKind: account.role,
      authorId: account.id,
      authorName: account.name,
      body: input.message,
      photo: input.photo,
    }
  )
  return toDetail(row, 'account')
}

/** A message from the contact form, sent without signing in. Only the number goes back. */
export async function openEnquiry(input: EnquiryInput) {
  checkModule(input.module)
  const subject = subjectOf(input.message)
  const duplicate = await findDuplicate({ accountId: null, phone: input.phone }, subject, input.message)
  if (duplicate) return { number: duplicate.number }

  const row = await createTicket(
    { kind: 'enquiry', module: input.module, name: input.name, phone: input.phone, subject },
    // Not signed in, so there is no account behind this message.
    { authorKind: 'customer', authorName: input.name, body: input.message }
  )
  return { number: row.number }
}

export async function listOwn(accountId: string, { limit, ...filter }: ListOwnTicketsInput) {
  const rows = await db.supportTicket.findMany({
    where: { ...filter, accountId },
    orderBy: [...newestFirst],
    take: limit,
  })
  return rows.map((row) => toTicket(row))
}

async function findOwn(accountId: string, id: string) {
  const row = await db.supportTicket.findFirst({ where: { id, accountId }, include: withMessages })
  if (!row) throw ApiError.notFound('Ticket')
  return row
}

export const getOwn = async (accountId: string, id: string) => toDetail(await findOwn(accountId, id), 'account')

export async function replyOwn(account: Account, id: string, input: ReplyInput) {
  const row = await findOwn(account.id, id)
  await addMessage(row, 'account', { kind: account.role as AccountRole, id: account.id, name: account.name }, input)
  return getOwn(account.id, id)
}

/* ---------- Staff ---------- */

export async function listAll({ limit, search, ...filter }: ListTicketsInput) {
  const has = { contains: search, mode: 'insensitive' } as const
  const rows = await db.supportTicket.findMany({
    where: {
      ...filter,
      ...(search ? { OR: [{ number: has }, { name: has }, { phone: has }, { subject: has }] } : {}),
    },
    orderBy: [...newestFirst],
    take: limit,
  })
  const assignees = await assigneesOf(rows)
  return rows.map((row) => toTicket(row, assignees))
}

/** How many tickets each tab of an admin list has. */
export async function summary(filter: SupportSummaryFilter): Promise<SupportSummaryDto> {
  const groups = await db.supportTicket.groupBy({ by: ['status'], where: filter, _count: { _all: true } })
  const count = (status: SupportStatus) => groups.find((group) => group.status === status)?._count._all ?? 0
  return { open: count('open'), in_progress: count('in_progress'), resolved: count('resolved'), closed: count('closed') }
}

async function findAny(id: string) {
  const row = await db.supportTicket.findUnique({ where: { id }, include: withMessages })
  if (!row) throw ApiError.notFound('Ticket')
  return row
}

export async function getAny(id: string) {
  const row = await findAny(id)
  return toDetail(row, 'staff', await assigneesOf([row]))
}

export async function replyAsStaff(staff: Staff, id: string, input: ReplyInput) {
  const row = await findAny(id)
  // Whoever answers first has the ticket, unless it was given to someone already.
  await addMessage(row, 'staff', { kind: 'staff', id: staff.id, name: staff.name }, input, {
    assigneeId: row.assigneeId ?? staff.id,
  })
  return getAny(id)
}

/** Staff change the status, the priority or who works on it. Any status can follow any other, also reopening. */
export async function updateTicket(staff: Staff, id: string, changes: UpdateTicketInput) {
  const row = await findAny(id)
  if (changes.assigneeId) {
    const assignee = await db.adminUser.findFirst({
      where: { id: changes.assigneeId, isActive: true, isAdmin: true },
      select: { id: true },
    })
    if (!assignee) throw ApiError.validation({ assigneeId: 'This staff member was not found.' })
  }
  await db.supportTicket.update({ where: { id }, data: changes })
  await recordAudit(staff.id, 'support.update', 'support_ticket', id, {
    number: row.number,
    from: { status: row.status, priority: row.priority, assigneeId: row.assigneeId },
    to: changes,
  })
  return getAny(id)
}

/* ---------- Shared ---------- */

async function addMessage(
  ticket: SupportTicket,
  from: Viewer,
  author: { kind: SupportAuthorKind; id: string; name: string },
  { body, photo }: ReplyInput,
  alsoSet: { assigneeId?: string } = {}
) {
  const status = statusAfterReply(ticket.status as SupportStatus, from)
  const now = new Date()
  await db.$transaction(async (tx) => {
    // The status in the condition stops a message from landing on a ticket that was closed a moment ago.
    const { count } = await tx.supportTicket.updateMany({
      where: { id: ticket.id, status: ticket.status },
      data: { ...alsoSet, status, lastMessageAt: now },
    })
    if (!count) throw ApiError.conflict('This ticket has just changed. Please try again.', 'TICKET_CHANGED')
    await tx.supportMessage.create({
      data: { ticketId: ticket.id, authorKind: author.kind, authorId: author.id, authorName: author.name, body, photo, createdAt: now },
    })
  })
}
