import { randomBytes } from 'node:crypto'
import { homeServiceStateNames, type HomeServiceState, type HsRewards } from '@contracts/home-services'
import { balanceOf, postEntry } from '@/core/payments/wallet'
import { db } from '@/config/database'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { getSettings } from './catalog.service'
import { notices } from './desk.service'
import { rewardOf } from './home-services.rules'

const module = 'home-services'
const titles: Record<string, string> = {
  'home-services.reward': 'Reward for a booking',
  'home-services.referrer': 'A friend booked with your code',
  'home-services.friend': 'Welcome reward',
}

/** Made the first time it is asked for. */
async function codeOf(accountId: string) {
  const found = await db.homeServiceReferralCode.findUnique({ where: { accountId } })
  if (found) return found.code
  // A clash of codes is very unlikely. The next request then tries another one.
  const code = randomBytes(4).toString('hex').slice(0, 6).toUpperCase()
  const row = await db.homeServiceReferralCode.upsert({ where: { accountId }, create: { accountId, code }, update: {} })
  return row.code
}

const finishedBookings = (customerId: string) => db.order.count({ where: { module, customerId, status: 'completed' } })

export async function rewards(accountId: string): Promise<HsRewards> {
  const settings = await getSettings()
  const [code, balancePaise, entries, friendsJoined, referred, finished] = await Promise.all([
    codeOf(accountId),
    balanceOf(accountId),
    db.walletEntry.findMany({
      where: { accountId, kind: { in: Object.keys(titles) } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
    db.homeServiceReferral.count({ where: { referrerId: accountId } }),
    db.homeServiceReferral.findUnique({ where: { refereeId: accountId } }),
    finishedBookings(accountId),
  ])
  return {
    code,
    balancePaise,
    earnedPaise: entries.reduce((sum, e) => sum + e.amountPaise, 0),
    friendsJoined,
    rewardPercent: settings.rewardPercent,
    referrerBonusPaise: settings.referrerBonusPaise,
    friendBonusPaise: settings.friendBonusPaise,
    canUseCode: !referred && finished === 0 && (settings.referrerBonusPaise > 0 || settings.friendBonusPaise > 0),
    entries: entries.map((e) => ({
      id: e.id,
      amountPaise: e.amountPaise,
      title: titles[e.kind] ?? e.kind,
      createdAt: e.createdAt.toISOString(),
    })),
  }
}

export async function useReferralCode(accountId: string, code: string) {
  const owner = await db.homeServiceReferralCode.findUnique({ where: { code } })
  const no = (why: string) => ApiError.validation({ code: why })
  if (!owner) throw no('There is no such code.')
  if (owner.accountId === accountId) throw no('This is your own code.')
  if (await finishedBookings(accountId)) throw no('A code is only for your first booking.')
  const { count } = await db.homeServiceReferral.createMany({
    data: [{ refereeId: accountId, referrerId: owner.accountId }],
    skipDuplicates: true,
  })
  if (!count) throw no('You have already used a code.')
  return rewards(accountId)
}

/** Runs with the change to "completed". Every amount has a reference of its own, so it is booked once. */
export async function payRewards(tx: Prisma.TransactionClient, orderId: string, customerId: string, servicesPaise: number) {
  const settings = await getSettings()
  await postEntry(tx, {
    accountId: customerId,
    amountPaise: rewardOf(servicesPaise, settings.rewardPercent),
    kind: 'home-services.reward',
    reference: `home-services:reward:${orderId}`,
  })
  const referral = await tx.homeServiceReferral.findUnique({ where: { refereeId: customerId } })
  if (!referral || referral.rewardedAt) return
  const { count } = await tx.homeServiceReferral.updateMany({
    where: { refereeId: customerId, rewardedAt: null },
    data: { rewardedAt: new Date() },
  })
  if (!count) return
  await postEntry(tx, {
    accountId: referral.referrerId,
    amountPaise: settings.referrerBonusPaise,
    kind: 'home-services.referrer',
    reference: `home-services:referrer:${customerId}`,
  })
  await postEntry(tx, {
    accountId: customerId,
    amountPaise: settings.friendBonusPaise,
    kind: 'home-services.friend',
    reference: `home-services:friend:${customerId}`,
  })
}

/** What happened to a customer's bookings, newest first. Read from the history of the orders. */
export async function notifications(customer: { id: string; createdAt: Date }) {
  const customerId = customer.id
  const [messages, events] = await Promise.all([notices('customers', customer.createdAt), db.orderEvent.findMany({
    where: { order: { module, customerId } },
    orderBy: { createdAt: 'desc' },
    take: 50,
  })])
  const news = messages.map(({ id, title, body, createdAt }) => ({ id, title, body, createdAt, bookingId: null }))
  const changes = events.map((e) => ({
    id: e.id,
    bookingId: e.orderId,
    title: homeServiceStateNames[e.toStatus as HomeServiceState] ?? e.toStatus,
    body: `Booking #${e.orderId.slice(-6).toUpperCase()}${e.reason ? `: ${e.reason}` : ''}`,
    createdAt: e.createdAt.toISOString(),
  }))
  return [...news, ...changes].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export async function referrals() {
  const rows = await db.homeServiceReferral.findMany({ orderBy: { createdAt: 'desc' }, take: 500 })
  const accounts = await db.account.findMany({
    where: { id: { in: rows.flatMap((r) => [r.refereeId, r.referrerId]) } },
    select: { id: true, phone: true },
  })
  const phone = new Map(accounts.map((a) => [a.id, a.phone]))
  return rows.map((r) => ({
    friend: phone.get(r.refereeId) ?? '',
    referrer: phone.get(r.referrerId) ?? '',
    createdAt: r.createdAt.toISOString(),
    rewardedAt: r.rewardedAt?.toISOString() ?? null,
  }))
}
