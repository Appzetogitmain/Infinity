import agora from 'agora-token'
import { isCall, type AppointmentMode, type CallDto } from '@contracts/healthcare'
import { db } from '@/config/database'
import { changeOrderStatus } from '@/core/orders/orders.service'
import { ApiError } from '@/utils/ApiError'
import { find, type Scope } from './appointments.view'
import { agoraKeys } from './features'
import { healthcareFlow as flow } from './healthcare.flow'
import { callWindow } from './rules'
import { tellStarted } from './tell'

export type Side = 'customer' | 'clinic'
/** Fixed numbers, so each side is in the call at most once: joining on a second phone ends it on the first. */
const uids: Record<Side, number> = { customer: 1, clinic: 2 }

/** Keeps when a side first came. The consultation has started once both did. */
export async function markJoined(orderId: string, side: Side) {
  const column = side === 'clinic' ? 'clinicJoinedAt' : 'customerJoinedAt'
  const { count } = await db.healthAppointment.updateMany({ where: { orderId, [column]: null }, data: { [column]: new Date() } })
  if (count && side === 'clinic') void tellStarted(orderId)
  // Read again: the other side may have joined at the same moment.
  const both = await db.healthAppointment.count({ where: { orderId, clinicJoinedAt: { not: null }, customerJoinedAt: { not: null }, order: { status: 'confirmed' } } })
  if (!both) return
  await changeOrderStatus({ module: 'healthcare', flow, id: orderId, to: 'arrived' }).catch((error: unknown) => {
    // The other side did this at the same moment.
    if (!(error instanceof ApiError)) throw error
  })
}

/** Lets one side into the call. Nothing is recorded: we keep only when each side first joined. */
export async function joinCall(scope: Scope, side: Side, orderId: string): Promise<CallDto> {
  const row = await find(scope, orderId)
  const mode = row.mode as AppointmentMode
  if (!isCall(mode)) throw ApiError.conflict('This appointment has no call.', 'NOT_ALLOWED')
  if (row.order.status !== 'confirmed' && row.order.status !== 'arrived') throw ApiError.conflict('This consultation is not open.', 'NOT_ALLOWED')
  const { from, until } = callWindow(row)
  const now = new Date()
  if (now < from) throw ApiError.conflict('You can join 10 minutes before the consultation starts.', 'TOO_EARLY')
  if (now >= until) throw ApiError.conflict('The time of this consultation is over.', 'TOO_LATE')
  const keys = await agoraKeys()
  if (!keys) throw new ApiError(503, 'Online consultation is not available now.', 'CALLS_UNAVAILABLE')

  const seconds = Math.ceil((until.getTime() - now.getTime()) / 1000)
  const uid = uids[side]
  const token = agora.RtcTokenBuilder.buildTokenWithUid(keys.appId, keys.certificate, orderId, uid, agora.RtcRole.PUBLISHER, seconds, seconds)
  if (!token) throw new ApiError(503, 'Online consultation is not available now.', 'CALLS_UNAVAILABLE')

  await markJoined(orderId, side)
  return { appId: keys.appId, channel: orderId, uid, token, mode, until: until.toISOString() }
}
