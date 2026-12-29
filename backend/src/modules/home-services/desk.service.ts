import { addressSchema } from '@contracts/addresses'
import type { HomeServiceState, HsAdminBook, HsLive, HsNoticeInput, HsSos } from '@contracts/home-services'
import { recordAudit } from '@/core/audit/audit'
import { pushNotice } from '@/core/notifications/push'
import { db } from '@/config/database'
import { ApiError } from '@/utils/ApiError'
import * as bookings from './bookings.service'
import { placeOf } from './zones.service'

/** What the office does: bookings by phone, the map, emergencies and messages. */

const module = 'home-services'
const running = ['assigned', 'on_the_way', 'in_progress', 'work_done']

/* ---------- Bookings by phone ---------- */

/** The customer with this phone number. Someone who never used the app gets an account, as at their first login. */
async function customerOf(phone: string, name: string) {
  await db.account.createMany({ data: [{ phone, role: 'customer', name }], skipDuplicates: true })
  const account = await db.account.findUniqueOrThrow({ where: { phone_role: { phone, role: 'customer' } } })
  if (!account.isActive) throw ApiError.conflict('This customer is blocked.', 'ACCOUNT_BLOCKED')
  return account
}

export async function quoteFor({ phone, items, couponCode, location }: Pick<HsAdminBook, 'phone' | 'items' | 'couponCode'> & { location: { latitude: number; longitude: number } | null }) {
  const customer = await db.account.findUnique({ where: { phone_role: { phone, role: 'customer' } } })
  const zoneId = location ? ((await placeOf(location, '')).zone?.id ?? null) : null
  return bookings.quote(customer?.id, { items, couponCode, isInstant: false, zoneId })
}

export async function bookFor(staffId: string, { phone, professionalId, ...input }: HsAdminBook, idempotencyKey: string) {
  const customer = await customerOf(phone, input.contactName)
  const booking = await bookings.book(customer, { ...input, isInstant: false, paymentMethod: 'cash', walletPaise: 0, zoneId: null }, idempotencyKey)
  await db.homeServiceBooking.update({ where: { orderId: booking.id }, data: { bookedBy: staffId } })
  await recordAudit(staffId, 'home-services.booking.create', 'orders', booking.id)
  // The same request again finds it assigned already.
  if (professionalId && !booking.professional) return bookings.assign(staffId, booking.id, professionalId)
  return bookings.adminGet(booking.id)
}

/* ---------- Map ---------- */

export async function live(): Promise<HsLive> {
  const [people, jobs] = await Promise.all([
    db.homeServiceProfessional.findMany({ where: { isActive: true, latitude: { not: null }, longitude: { not: null } } }),
    db.homeServiceBooking.findMany({ where: { order: { module, status: { in: running } } }, include: { order: true, professional: true }, take: 500 }),
  ])
  return {
    professionals: people.map((p) => ({
      id: p.id, name: p.name, phone: p.phone, isOnline: p.isOnline, location: { latitude: p.latitude ?? 0, longitude: p.longitude ?? 0 },
      seenAt: (p.locationAt ?? p.createdAt).toISOString(),
      jobId: jobs.find((j) => j.professionalId === p.id && j.order.status === 'on_the_way')?.orderId ?? null,
    })),
    jobs: jobs.map((j) => ({
      id: j.orderId, status: j.order.status as HomeServiceState, customer: j.contactName, professional: j.professional?.name ?? '', scheduledAt: j.scheduledAt.toISOString(),
      location: addressSchema.parse(j.address).location,
    })),
  }
}

/** Where customers asked for visits in the last days. */
export async function heat(days: number) {
  const rows = await db.homeServiceBooking.findMany({
    where: { order: { module, createdAt: { gte: new Date(Date.now() - days * 86_400_000) } } }, select: { address: true, order: { select: { status: true } } }, take: 3000,
  })
  return rows.map((r) => ({
    location: addressSchema.parse(r.address).location,
    kind: r.order.status === 'completed' ? ('done' as const) : r.order.status.startsWith('cancelled') ? ('lost' as const) : ('open' as const),
  }))
}

/* ---------- Emergencies ---------- */

export async function sos(account: { id: string; role: string }, { location, bookingId }: HsSos) {
  const last = await db.homeServiceAlert.findFirst({ where: { accountId: account.id, resolvedAt: null, createdAt: { gt: new Date(Date.now() - 60_000) } } })
  // Pressed again within a minute: the same emergency, with a newer place.
  if (last) await db.homeServiceAlert.update({ where: { id: last.id }, data: { ...(location ?? {}) } })
  else await db.homeServiceAlert.create({ data: { accountId: account.id, role: account.role, orderId: bookingId, ...(location ?? {}) } })
}

export async function alerts() {
  const rows = await db.homeServiceAlert.findMany({ orderBy: { createdAt: 'desc' }, take: 300 })
  const accounts = await db.account.findMany({ where: { id: { in: rows.map((r) => r.accountId) } }, select: { id: true, name: true, phone: true } })
  return rows.map((r) => {
    const who = accounts.find((a) => a.id === r.accountId)
    return {
      id: r.id, role: r.role === 'partner' ? ('partner' as const) : ('customer' as const), name: who?.name ?? '', phone: who?.phone ?? '', bookingId: r.orderId, note: r.note,
      location: r.latitude !== null && r.longitude !== null ? { latitude: r.latitude, longitude: r.longitude } : null,
      createdAt: r.createdAt.toISOString(), resolvedAt: r.resolvedAt?.toISOString() ?? null,
    }
  })
}

export async function resolve(staffId: string, id: string, note: string) {
  const { count } = await db.homeServiceAlert.updateMany({ where: { id, resolvedAt: null }, data: { resolvedAt: new Date(), note } })
  if (!count) throw ApiError.conflict('This alert is already closed.', 'RESOLVED')
  await recordAudit(staffId, 'home-services.alert.resolve', 'home_service_alerts', id)
  return { id }
}

/* ---------- Messages ---------- */

const toNotice = (n: { id: string; audience: string; title: string; body: string; createdAt: Date }) => ({
  id: n.id, title: n.title, body: n.body, audience: n.audience === 'professionals' ? ('professionals' as const) : ('customers' as const), createdAt: n.createdAt.toISOString(),
})
export const notices = async (audience?: HsNoticeInput['audience'], since?: Date) =>
  (await db.homeServiceNotice.findMany({ where: { audience, createdAt: { gte: since } }, orderBy: { createdAt: 'desc' }, take: 50 })).map(toNotice)

/** Goes to those who booked here before, or to all professionals with the app. */
export async function sendNotice(staffId: string, input: HsNoticeInput) {
  const row = await db.homeServiceNotice.create({ data: input })
  await recordAudit(staffId, 'home-services.notice.send', 'home_service_notices', row.id, { audience: input.audience })
  const to =
    input.audience === 'customers'
      ? (await db.order.findMany({ where: { module }, distinct: ['customerId'], select: { customerId: true } })).map((o) => o.customerId)
      : (await db.homeServiceProfessional.findMany({ where: { isActive: true, accountId: { not: null } }, select: { accountId: true } })).flatMap((p) => p.accountId ?? [])
  void pushNotice(to, { key: `hs-notice:${row.id}`, title: input.title, body: input.body })
  return toNotice(row)
}
