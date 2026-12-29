import { timingSafeEqual } from 'node:crypto'
import { addressSchema } from '@contracts/addresses'
import {
  hsExtraSchema,
  hsItemSchema,
  type HomeServiceState,
  type HsEarnings,
  type HsExtra,
  type HsJob,
  type HsJobStep,
  type HsMe,
  type HsMeInput,
} from '@contracts/home-services'
import { db } from '@/config/database'
import { env } from '@/config/env'
import { listApplications, signup } from '@/core/partners-kyc/partners.service'
import { pushNotice } from '@/core/notifications/push'
import { changeOrderStatus } from '@/core/orders/orders.service'
import { balanceOf, lockWallet, postEntry } from '@/core/payments/wallet'
import { recordAudit } from '@/core/audit/audit'
import { open, seal } from '@/core/settings/secret-box'
import type { HomeServiceProfessional } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { dueOf, finish, include, type Row } from './bookings.service'
import { getSettings } from './catalog.service'
import { homeServicesFlow as flow } from './home-services.flow'
import { commissionOf, earningOf } from './home-services.rules'
import { isAway, mustOwnWorker, payForJob } from './team.service'

const module = 'home-services'
type Account = { id: string; phone: string; name: string | null }

/**
 * The professional behind a partner account. Made when an admin opens the list or the approved partner opens the app,
 * whichever is first; one the admin had already added with the same phone number is linked instead.
 */
export async function professionalOf(account: Account): Promise<HomeServiceProfessional> {
  const mine = await db.homeServiceProfessional.findUnique({ where: { accountId: account.id } })
  if (mine) return mine
  const { applications, profile } = await signup(account.id)
  const application = applications.find((a) => a.service === 'home-services')
  if (application?.status !== 'approved') throw new ApiError(403, 'Your sign-up for Home Service is not approved yet.', 'NOT_APPROVED')
  return db.homeServiceProfessional.upsert({
    where: { phone: account.phone },
    create: { phone: account.phone, name: application.businessName || profile?.ownerName || 'Professional', accountId: account.id },
    update: { accountId: account.id },
  })
}

/** Approved partners who have not opened the app yet are professionals too, so an admin can give them a booking. */
export async function addApproved() {
  const approved = await listApplications({ service: 'home-services', status: 'approved' })
  const [accounts, known] = await Promise.all([
    db.account.findMany({ where: { role: 'partner', phone: { in: approved.map((a) => a.phone) } }, select: { id: true, phone: true, name: true } }),
    db.homeServiceProfessional.findMany({ where: { accountId: { not: null } }, select: { accountId: true } }),
  ])
  for (const account of accounts) if (!known.some((p) => p.accountId === account.id)) await professionalOf(account)
}

/** Only an active professional works. */
export async function worker(account: Account) {
  const me = await professionalOf(account)
  if (!me.isActive) throw new ApiError(403, 'Your account is switched off. Please contact support.', 'SWITCHED_OFF')
  return me
}

export async function me(account: Account): Promise<HsMe> {
  const p = await professionalOf(account)
  const [balancePaise, settings, rated, categories] = await Promise.all([
    balanceOf(account.id),
    getSettings(),
    db.homeServiceBooking.aggregate({ where: { professionalId: p.id, rating: { not: null } }, _avg: { rating: true }, _count: true }),
    db.homeServiceCategory.findMany({ where: { isActive: true, services: { some: { isActive: true } } }, orderBy: { sortOrder: 'asc' }, select: { id: true, name: true } }),
  ])
  return {
    id: p.id,
    name: p.name,
    phone: p.phone,
    photo: p.photo,
    city: p.city,
    categoryIds: p.categoryIds,
    isOnline: p.isOnline,
    isActive: p.isActive,
    balancePaise,
    commissionPercent: commissionOf(settings, p.level),
    levelName: settings.levelsEnabled ? (settings.levels[p.level - 1]?.name ?? '') : '',
    credits: p.credits,
    creditsPerJob: settings.creditsPerJob,
    subscriptionEndsAt: p.subscriptionEndsAt?.toISOString() ?? null,
    trainingRequired: settings.trainingRequired,
    trainingScore: p.trainingScore,
    isTrained: (p.trainingScore ?? -1) >= settings.trainingPassPercent,
    offlineNeedsApproval: settings.offlineNeedsApproval,
    rating: Math.round((rated._avg.rating ?? 0) * 10) / 10,
    ratingCount: rated._count,
    categories,
  }
}

export async function saveMe(account: Account, input: HsMeInput) {
  const p = await worker(account)
  if (input.isOnline === false && p.isOnline && (await getSettings()).offlineNeedsApproval) {
    throw ApiError.conflict('Ask for time away under More. You are offline once an admin allows it.', 'ASK_LEAVE')
  }
  if (input.isOnline) await mustBeTrained(p)
  await db.homeServiceProfessional.update({ where: { id: p.id }, data: input })
  return me(account)
}

export async function saveLocation(account: Account, at: { latitude: number; longitude: number }) {
  const p = await worker(account)
  await db.homeServiceProfessional.update({ where: { id: p.id }, data: { ...at, locationAt: new Date() } })
}

async function mustBeTrained(p: HomeServiceProfessional) {
  const { trainingRequired, trainingPassPercent } = await getSettings()
  if (trainingRequired && (p.trainingScore ?? -1) < trainingPassPercent) throw ApiError.conflict('Pass the training test first. You find it under More.', 'NOT_TRAINED')
}

/* ---------- Jobs ---------- */

function toJob(row: Row, professionalId: string, commissionPercent: number): HsJob {
  const isMine = row.professionalId === professionalId
  const address = addressSchema.parse(row.address)
  const extras = row.extrasStatus === 'accepted' ? row.extrasPaise : 0
  return {
    id: row.orderId,
    status: row.order.status as HomeServiceState,
    isMine,
    createdAt: row.order.createdAt.toISOString(),
    scheduledAt: row.scheduledAt.toISOString(),
    isInstant: row.isInstant,
    // Before accepting: only what is needed to decide.
    customerName: isMine ? row.contactName : (row.contactName.split(' ')[0] ?? ''),
    phone: isMine ? row.phone : '',
    address: isMine ? [address.line, address.landmark, address.city, address.pincode].filter(Boolean).join(', ') : '',
    area: `${address.city} ${address.pincode}`,
    location: isMine ? address.location : null,
    note: isMine ? row.note : '',
    items: hsItemSchema.array().parse(row.items),
    totalPaise: Number(row.order.totalPaise),
    extras: hsExtraSchema.array().parse(row.extras),
    extrasPaise: row.extrasPaise,
    extrasStatus: row.extrasStatus as HsJob['extrasStatus'],
    collectPaise: dueOf(row),
    earnPaise: earningOf(row.itemsPaise - row.discountPaise + extras, commissionPercent),
    rating: isMine ? row.rating : null,
    review: isMine ? row.review : '',
    worker: isMine && row.worker ? { id: row.worker.id, name: row.worker.name, phone: row.worker.phone } : null,
  }
}

const fits = (p: HomeServiceProfessional, row: Row) => {
  const city = addressSchema.parse(row.address).city.trim().toLowerCase()
  const items = hsItemSchema.array().parse(row.items)
  return (
    !row.refusedBy.includes(p.id) &&
    (!p.zoneIds.length || (row.zoneId !== null && p.zoneIds.includes(row.zoneId))) &&
    (!p.city || p.city.trim().toLowerCase() === city) &&
    (!p.categoryIds.length || items.every((i) => !i.categoryId || p.categoryIds.includes(i.categoryId))) &&
    // An online booking is offered once it is paid.
    (row.paymentMethod !== 'online' || row.paidAt !== null)
  )
}

/** New jobs nobody took yet. Empty while the professional is offline. */
export async function offers(account: Account) {
  const p = await worker(account)
  if (!p.isOnline || (await isAway(p.id))) return []
  const [rows, settings] = await Promise.all([
    db.homeServiceBooking.findMany({
      where: { professionalId: null, order: { module, status: { in: ['created', 'confirmed'] } } },
      include,
      orderBy: { scheduledAt: 'asc' },
      take: 100,
    }),
    getSettings(),
  ])
  return rows.filter((row) => fits(p, row)).map((row) => toJob(row, p.id, commissionOf(settings, p.level)))
}

export async function jobs(account: Account) {
  const p = await worker(account)
  const [rows, settings] = await Promise.all([
    db.homeServiceBooking.findMany({ where: { professionalId: p.id }, include, orderBy: { scheduledAt: 'desc' }, take: 200 }),
    getSettings(),
  ])
  return rows.map((row) => toJob(row, p.id, commissionOf(settings, p.level)))
}

async function mine(p: HomeServiceProfessional, id: string) {
  const row = await db.homeServiceBooking.findFirst({ where: { orderId: id, professionalId: p.id }, include })
  if (!row) throw ApiError.notFound('Job')
  return row
}

export async function job(account: Account, id: string) {
  const p = await worker(account)
  return toJob(await mine(p, id), p.id, commissionOf(await getSettings(), p.level))
}

export async function accept(account: Account, id: string) {
  const p = await worker(account)
  const row = await db.homeServiceBooking.findFirst({ where: { orderId: id, order: { module } }, include })
  const taken = () => ApiError.conflict('This job is no longer free.', 'JOB_TAKEN')
  if (!row || row.professionalId || !fits(p, row)) throw taken()
  await mustBeTrained(p)
  const settings = await getSettings()
  // Two professionals can tap at once: the change of status lets only one through.
  await changeOrderStatus({
    module,
    flow,
    id,
    to: 'assigned',
    actorId: account.id,
    alsoSave: async (tx) => {
      const { count } = await tx.homeServiceBooking.updateMany({ where: { orderId: id, professionalId: null }, data: { professionalId: p.id } })
      if (!count) throw taken()
      const creditsUsed = await payForJob(tx, p, settings, `Job #${id.slice(-6).toUpperCase()}`)
      if (creditsUsed) await tx.homeServiceBooking.update({ where: { orderId: id }, data: { creditsUsed } })
    },
  })
  void pushNotice([row.order.customerId], { key: `hs:${id}`, title: 'Professional assigned', body: `${p.name} will come to you.` })
  return job(account, id)
}

export async function refuse(account: Account, id: string) {
  const p = await worker(account)
  await db.homeServiceBooking.updateMany({
    where: { orderId: id, professionalId: null, NOT: { refusedBy: { has: p.id } } },
    data: { refusedBy: { push: p.id } },
  })
}

/** Gives an accepted job back, before the work starts. It is then offered to the others. */
export async function release(account: Account, id: string, reason: string) {
  const p = await worker(account)
  const row = await mine(p, id)
  if (row.order.status !== 'assigned' && row.order.status !== 'on_the_way') {
    throw ApiError.conflict('This job can no longer be given back.', 'TOO_LATE')
  }
  await changeOrderStatus({
    module,
    flow,
    id,
    to: 'confirmed',
    actorId: account.id,
    reason,
    alsoSave: async (tx) => {
      await tx.homeServiceBooking.update({ where: { orderId: id }, data: { professionalId: null, workerId: null, creditsUsed: 0, refusedBy: { push: p.id } } })
    },
  })
}

/** The professional sends a helper, or comes in person again. */
export async function sendWorker(account: Account, id: string, workerId: string | null) {
  const p = await worker(account)
  await mine(p, id)
  if (workerId) await mustOwnWorker(p, workerId)
  await db.homeServiceBooking.update({ where: { orderId: id }, data: { workerId } })
  return job(account, id)
}

const isCode = (given: string, code: string) => given.length === code.length && timingSafeEqual(Buffer.from(given), Buffer.from(code))
const steps: Partial<Record<HomeServiceState, HsJobStep['to'][]>> = {
  assigned: ['on_the_way', 'in_progress'],
  on_the_way: ['in_progress'],
  in_progress: ['work_done'],
  work_done: ['completed'],
}

export async function step(account: Account, id: string, { to, code }: HsJobStep) {
  const p = await worker(account)
  const row = await mine(p, id)
  if (!steps[row.order.status as HomeServiceState]?.includes(to)) {
    throw ApiError.conflict('This job cannot move to that step now.', 'INVALID_TRANSITION')
  }
  if (to === 'in_progress' && !isCode(code, row.startCode)) throw ApiError.validation({ code: 'Ask the customer for the start code.' })
  if (to === 'work_done' && row.extrasStatus === 'asked') {
    throw ApiError.conflict('The customer has not answered to the extra work yet.', 'EXTRAS_OPEN')
  }
  if (to === 'completed' && !isCode(code, row.doneCode)) throw ApiError.validation({ code: 'Ask the customer for the completion code.' })
  await changeOrderStatus({
    module,
    flow,
    id,
    to,
    actorId: account.id,
    alsoSave: async (tx, order) => {
      if (to === 'completed') await finish(tx, id, order.customerId)
    },
  })
  return job(account, id)
}

export async function askExtras(account: Account, id: string, extras: HsExtra[]) {
  const p = await worker(account)
  const row = await mine(p, id)
  if (row.order.status !== 'in_progress') throw ApiError.conflict('Extra work can be added while you work.', 'NOT_WORKING')
  if (row.extrasStatus === 'accepted') throw ApiError.conflict('The customer has already accepted extra work.', 'EXTRAS_ACCEPTED')
  const extrasPaise = extras.reduce((sum, e) => sum + e.pricePaise * e.quantity, 0)
  await db.homeServiceBooking.update({ where: { orderId: id }, data: { extras, extrasPaise, extrasStatus: 'asked' } })
  return job(account, id)
}

/* ---------- Money ---------- */

function encryptionKey() {
  if (!env.ENCRYPTION_KEY) throw new ApiError(503, 'Withdrawals are not available yet.', 'NO_ENCRYPTION_KEY')
  return env.ENCRYPTION_KEY
}

const titles: Record<string, string> = { 'home-services.job': 'Job', 'home-services.withdrawal': 'Withdrawal', 'home-services.pack': 'Credits or subscription' }

export async function earnings(account: Account): Promise<HsEarnings> {
  const p = await professionalOf(account)
  const [balancePaise, entries, withdrawals] = await Promise.all([
    balanceOf(account.id),
    db.walletEntry.findMany({ where: { accountId: account.id, kind: { in: Object.keys(titles) } }, orderBy: { createdAt: 'desc' }, take: 200 }),
    db.homeServiceWithdrawal.findMany({ where: { professionalId: p.id }, orderBy: { createdAt: 'desc' }, take: 50 }),
  ])
  return {
    balancePaise,
    askedPaise: withdrawals.filter((w) => w.status === 'asked').reduce((sum, w) => sum + w.amountPaise, 0),
    entries: entries.map((e) => ({
      id: e.id,
      amountPaise: e.amountPaise,
      title: `${titles[e.kind] ?? e.kind} #${e.reference.slice(-6).toUpperCase()}`,
      createdAt: e.createdAt.toISOString(),
    })),
    withdrawals: withdrawals.map((w) => ({ id: w.id, amountPaise: w.amountPaise, status: w.status, note: w.note, createdAt: w.createdAt.toISOString() })),
  }
}

/** The money leaves the balance at once, so it cannot be asked for twice. A refusal puts it back. */
export async function withdraw(account: Account, amountPaise: number, payTo: string) {
  const p = await worker(account)
  await db.$transaction(async (tx) => {
    await lockWallet(tx, account.id)
    if ((await balanceOf(account.id, tx)) < amountPaise) throw ApiError.conflict('Your balance is too low.', 'BALANCE_TOO_LOW')
    const row = await tx.homeServiceWithdrawal.create({
      data: { professionalId: p.id, accountId: account.id, amountPaise, payTo: seal(payTo, encryptionKey()) },
    })
    await postEntry(tx, { accountId: account.id, amountPaise: -amountPaise, kind: 'home-services.withdrawal', reference: `home-services:withdrawal:${row.id}` })
  })
  return earnings(account)
}

export async function withdrawals(staffId: string) {
  const rows = await db.homeServiceWithdrawal.findMany({ orderBy: { createdAt: 'desc' }, take: 300 })
  const people = await db.homeServiceProfessional.findMany({ where: { id: { in: rows.map((r) => r.professionalId) } } })
  await recordAudit(staffId, 'home-services.withdrawals.view', 'home_service_withdrawals')
  return rows.map((row) => {
    const p = people.find((x) => x.id === row.professionalId)
    return {
      id: row.id,
      name: p?.name ?? '',
      phone: p?.phone ?? '',
      amountPaise: row.amountPaise,
      payTo: row.status === 'asked' ? open(row.payTo, encryptionKey()) : '',
      status: row.status,
      note: row.note,
      createdAt: row.createdAt.toISOString(),
    }
  })
}

export async function answerWithdrawal(staffId: string, id: string, paid: boolean, note: string) {
  await db.$transaction(async (tx) => {
    const { count } = await tx.homeServiceWithdrawal.updateMany({
      where: { id, status: 'asked' },
      data: { status: paid ? 'paid' : 'refused', note, answeredAt: new Date() },
    })
    if (!count) throw ApiError.conflict('This request was already answered.', 'ANSWERED')
    if (paid) return
    const row = await tx.homeServiceWithdrawal.findUniqueOrThrow({ where: { id } })
    await postEntry(tx, { accountId: row.accountId, amountPaise: row.amountPaise, kind: 'home-services.withdrawal', reference: `home-services:withdrawal-back:${id}` })
  })
  await recordAudit(staffId, 'home-services.withdrawal.answer', 'home_service_withdrawals', id, { paid })
}
