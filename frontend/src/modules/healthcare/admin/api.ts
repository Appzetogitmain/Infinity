import type { z } from 'zod'
import type { ApprovalStatus, HealthcareState } from '@shared/contracts/healthcare'
import type { Tone } from '../../../admin/look'
import { adminSession } from '../../../shell/session'

export const api = <T extends z.ZodType>(path: string, schema: T, options?: Parameters<typeof adminSession.moduleRequest>[3]) =>
  adminSession.moduleRequest('healthcare', path, schema, options)

/** Times of appointments are Indian, wherever the admin is. */
export const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })
export const todayInIndia = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

export const approvalTones: Record<ApprovalStatus, Tone> = { approved: 'green', pending: 'amber', rejected: 'red' }
export const stateTone = (status: HealthcareState): Tone =>
  status === 'completed' || status === 'confirmed' ? 'green' : status === 'arrived' ? 'blue' : status === 'requested' || status === 'awaiting_payment' ? 'amber' : 'red'
export const canCancel = (status: HealthcareState) => ['awaiting_payment', 'requested', 'confirmed', 'arrived'].includes(status)
