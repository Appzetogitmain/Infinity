import { z } from 'zod'
import { ApiRequestError } from '@shared/contracts/http'
import type { LaundryState, OrderCard } from '@shared/contracts/laundry'
import { adminShopSchema } from '@shared/contracts/laundry/admin'
import type { PaymentState } from '@shared/contracts/laundry/board'
import type { Tone } from '../../../admin/look'
import { adminSession } from '../../../shell/session'
import { useLoad } from '../../../shell/useLoad'

/** The pages show one line for an error, so the messages of the fields become that line, without the names the server gives them. */
export const api = <T extends z.ZodType>(path: string, schema: T, options?: Parameters<typeof adminSession.moduleRequest>[3]) =>
  adminSession.moduleRequest('laundry', path, schema, options).catch((error: unknown) => {
    const fields = error instanceof ApiRequestError ? Object.values(error.fieldErrors ?? {}) : []
    throw fields.length ? new ApiRequestError((error as ApiRequestError).status, fields.join(' '), (error as ApiRequestError).code) : error
  })

/** Times are Indian, wherever the admin is. */
const timeZone = 'Asia/Kolkata'
export const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone })
export const dayOf = (at: number | string) => new Date(at).toLocaleDateString('en-CA', { timeZone })
export const showDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC', year: 'numeric' })
export const mapLink = ({ latitude, longitude }: { latitude: number; longitude: number }) => `https://www.google.com/maps?q=${latitude},${longitude}`

export const stateNames: Record<LaundryState, string> = {
  accepted: 'Accepted', arrived: 'At the customer', awaiting_approval: 'Awaiting approval', cancelled: 'Cancelled', collected: 'Collected', completed: 'Completed', confirmed: 'Confirmed', declined: 'Declined', delivered: 'Delivered', expired: 'Not answered',
  out_for_delivery: 'Out for delivery', pending: 'New', processing: 'Processing', quality_check: 'Quality check', ready: 'Ready', received: 'Inspection', return_requested: 'Return requested', returned: 'Returned', returning: 'Going back',
}
export const toneOf = ({ status, isLate }: Pick<OrderCard, 'status' | 'isLate'>): Tone =>
  isLate ? 'red' : ['completed', 'delivered', 'ready'].includes(status) ? 'green' : ['pending', 'awaiting_approval', 'return_requested'].includes(status) ? 'amber' : ['cancelled', 'declined', 'expired', 'returned'].includes(status) ? 'grey' : 'blue'
/** A place in a line, without what is empty. */
export const addressText = (address: { line: string; landmark: string; city: string; pincode: string } | null) => (address ? [address.line, address.landmark, address.city, address.pincode].filter(Boolean).join(', ') : '')
/** Every handover has one id, so sending it again after a lost answer saves it once. */
export const newId = () => crypto.randomUUID()
/** A page of the Laundry admin, such as "orders/all". */
export const home = (page: string) => `/admin/modules/laundry/${page}`

const shopsSchema = z.array(adminShopSchema)
export const fetchShops = () => api('/shops', shopsSchema)
/** The cities that have a shop. */
export const useCities = () => [...new Set((useLoad(fetchShops).data ?? []).map((shop) => shop.city))].sort()

export const paymentNames: Record<PaymentState, string> = { due: 'Pending', not_needed: 'Not needed', paid: 'Paid', refunded: 'Refunded' }
export const paymentTones: Record<PaymentState, Tone> = { due: 'amber', not_needed: 'grey', paid: 'green', refunded: 'blue' }
export const payNames = { cash: 'Cash', online: 'Online' } as const
