import type { RequestHandler } from 'express'
import type { ChatDto, ChatInput } from '@contracts/healthcare'
import { db } from '@/config/database'
import { open, seal } from '@/core/settings/secret-box'
import { ApiError } from '@/utils/ApiError'
import { find, type AppointmentRow, type Scope } from './appointments.view'
import { markJoined, type Side } from './calls.service'
import { chatIsOn } from './features'
import { secret } from './records.service'
import { canReadChat, canWriteChat } from './rules'

/** Chat consultation. The messages are encrypted, and only the customer and the clinic of the appointment read them. */

const MAX_MESSAGES = 500

/** Every route of the chat is "not found" while it is switched off. */
export const whileChatIsOn: RequestHandler = async (_req, _res, next) => {
  if (!(await chatIsOn())) throw ApiError.notFound('Page')
  next()
}

async function load(scope: Scope, side: Side, orderId: string) {
  const row = await find(scope, orderId)
  if (row.mode !== 'chat') throw ApiError.conflict('This appointment has no chat.', 'NOT_ALLOWED')
  if (!canReadChat(side, row.order.status, row.endAt)) throw ApiError.conflict('This chat is closed.', 'NOT_ALLOWED')
  return row
}

async function toChat(row: AppointmentRow, side: Side): Promise<ChatDto> {
  const rows = await db.healthMessage.findMany({ where: { appointmentId: row.orderId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: MAX_MESSAGES })
  return {
    canWrite: canWriteChat(row.order.status, row),
    messages: rows.map((one) => ({ id: one.id, isMine: one.side === side, text: open(one.text, secret()), at: one.createdAt.toISOString() })),
  }
}

export const readChat = async (scope: Scope, side: Side, orderId: string) => toChat(await load(scope, side, orderId), side)

/** The first message of each side counts as joining, as in a call. */
export async function sendMessage(scope: Scope, side: Side, orderId: string, { id, text }: ChatInput): Promise<ChatDto> {
  const row = await load(scope, side, orderId)
  if (!canWriteChat(row.order.status, row)) throw ApiError.conflict('You can write from 10 minutes before the consultation until 15 minutes after it.', 'NOT_ALLOWED')
  if ((await db.healthMessage.count({ where: { appointmentId: orderId } })) >= MAX_MESSAGES) throw ApiError.conflict('This chat is full.', 'CHAT_FULL')
  await db.healthMessage.createMany({ data: [{ id, appointmentId: orderId, side, text: seal(text, secret()) }], skipDuplicates: true })
  if (!(await db.healthMessage.count({ where: { id, appointmentId: orderId, side } }))) throw ApiError.conflict('Please send this message again.', 'NOT_ALLOWED')
  await markJoined(orderId, side)
  return toChat(await find(scope, orderId), side)
}
