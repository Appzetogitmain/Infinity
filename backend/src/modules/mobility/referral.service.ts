import { randomInt } from 'node:crypto'
import type { ReferralDto } from '@contracts/mobility'
import { db } from '@/config/database'
import { postEntry } from '@/core/payments/wallet'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { getSettings } from './settings.service'

/** Letters and digits that cannot be confused when read out. */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const newCode = () => Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join('')

const finishedRides = (tx: Prisma.TransactionClient, accountId: string, role: string) =>
  tx.taxiRide.count({
    where: { settledAt: { not: null }, ...(role === 'driver' ? { driverId: accountId } : { order: { customerId: accountId } }) },
  })

const ownRow = (accountId: string) =>
  db.taxiReferral.upsert({ where: { accountId }, create: { accountId, code: newCode() }, update: {} })

export async function getReferral({ id, role }: { id: string; role: string }): Promise<ReferralDto> {
  const [row, invited, rewarded, finished, { referral }] = await Promise.all([
    ownRow(id),
    db.taxiReferral.count({ where: { referredById: id } }),
    db.taxiReferral.count({ where: { referredById: id, rewardedAt: { not: null } } }),
    finishedRides(db, id, role),
    getSettings(),
  ])
  const { isEnabled, rides, referrerPaise, invitedPaise } = referral
  return {
    code: row.code, isEnabled, rides, referrerPaise, invitedPaise, invited, rewarded,
    canUseCode: isEnabled && !row.referredById && !finished,
  }
}

/** Only before the first ride, only once, and only between two people of the same app. */
export async function useCode(account: { id: string; role: string }, code: string) {
  const { canUseCode } = await getReferral(account)
  if (!canUseCode) throw ApiError.conflict('You can no longer use an invite code.', 'CANNOT_USE_CODE')
  const referrer = await db.taxiReferral.findUnique({ where: { code } })
  const owner = referrer && (await db.account.findUnique({ where: { id: referrer.accountId } }))
  if (!owner?.isActive || owner.role !== account.role || owner.id === account.id) {
    throw ApiError.validation({ code: 'This invite code does not exist.' })
  }
  await db.taxiReferral.updateMany({ where: { accountId: account.id, referredById: null }, data: { referredById: owner.id } })
  return getReferral(account)
}

/** Runs with every settled ride. Pays both people once, when the invited one has finished enough rides. */
export async function rewardReferral(tx: Prisma.TransactionClient, accountId: string, role: 'customer' | 'driver') {
  const { referral } = await getSettings()
  if (!referral.isEnabled) return
  const row = await tx.taxiReferral.findUnique({ where: { accountId } })
  if (!row?.referredById || row.rewardedAt || (await finishedRides(tx, accountId, role)) < referral.rides) return
  if (referral.maxRewards) {
    const paid = await tx.taxiReferral.count({ where: { referredById: row.referredById, rewardedAt: { not: null } } })
    if (paid >= referral.maxRewards) return
  }
  const { count } = await tx.taxiReferral.updateMany({ where: { accountId, rewardedAt: null }, data: { rewardedAt: new Date() } })
  if (!count) return
  const reward = (to: string, amountPaise: number, who: string) =>
    postEntry(tx, { accountId: to, amountPaise, kind: 'referral', reference: `referral:${accountId}:${who}` })
  await reward(row.referredById, referral.referrerPaise, 'referrer')
  await reward(accountId, referral.invitedPaise, 'invited')
}
