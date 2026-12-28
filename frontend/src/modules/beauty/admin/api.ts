import type { z } from 'zod'
import type { AppointmentDto, OwnedSalonDto, SaleDto } from '@shared/contracts/beauty'
import type { Tone } from '../../../admin/look'
import { adminSession } from '../../../shell/session'

export const api = <T extends z.ZodType>(path: string, schema: T, options?: Parameters<typeof adminSession.moduleRequest>[3]) =>
  adminSession.moduleRequest('beauty', path, schema, options)

/** Times of visits are Indian, wherever the admin is. */
export const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })
export const todayInIndia = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
export const mapLink = ({ latitude, longitude }: OwnedSalonDto['location']) => `https://www.google.com/maps?q=${latitude},${longitude}`

export const approvalTones: Record<OwnedSalonDto['status'], Tone> = { approved: 'green', pending: 'amber', rejected: 'red' }
export const visitTone = (status: AppointmentDto['status']): Tone => {
  if (status === 'completed' || status === 'confirmed') return 'green'
  if (status === 'checked_in' || status === 'in_service' || status === 'on_the_way') return 'blue'
  return ['awaiting_payment', 'requested', 'rescheduled'].includes(status) ? 'amber' : 'red'
}
export const saleTone = (status: SaleDto['status']): Tone =>
  status === 'completed' ? 'green' : status === 'cancelled' || status === 'expired' ? 'red' : status === 'awaiting_payment' ? 'amber' : 'blue'
/** An admin can end a visit until the work has started. */
export const canCancel = (status: AppointmentDto['status']) =>
  ['awaiting_payment', 'requested', 'confirmed', 'rescheduled', 'on_the_way', 'checked_in'].includes(status)
