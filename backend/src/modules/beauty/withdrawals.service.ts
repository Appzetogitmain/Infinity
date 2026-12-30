import type {
  AdminBeautyWithdrawalDto, AnswerWithdrawal, AskWithdrawal, BeautyWithdrawalDto, BeautyWithdrawalState, OwnerMoneyDto, SettlementDto,
} from '@contracts/beauty/admin'
import type { PayTo } from '@contracts/payments'
import { db } from '@/config/database'
import { env } from '@/config/env'
import { recordAudit } from '@/core/audit/audit'
import { balanceOf, lockWallet, postEntry } from '@/core/payments/wallet'
import { open, seal } from '@/core/settings/secret-box'
import type { BeautyWithdrawal, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { withdrawalBefore } from './rules'
import { getSettings } from './settings.service'

/**
 * A salon owner asks for the money in their balance, and an admin approves it, sends it by bank or UPI and writes that
 * down. The amount leaves the balance when it is asked for, so it can never be spent or asked for twice.
 */

type Tx = Prisma.TransactionClient
const entity = 'beauty_withdrawal'
const waiting: BeautyWithdrawalState[] = ['requested', 'approved']

function encryptionKey() {
  if (!env.ENCRYPTION_KEY) throw new ApiError(503, 'Withdrawals are not available yet.', 'NO_ENCRYPTION_KEY')
  return env.ENCRYPTION_KEY
}
const toDto = (row: BeautyWithdrawal): BeautyWithdrawalDto => ({
  id: row.id, amountPaise: row.amountPaise, status: row.status as BeautyWithdrawalState, reason: row.reason, reference: row.reference,
  createdAt: row.createdAt.toISOString(), decidedAt: row.decidedAt?.toISOString() ?? null,
})
/** The money goes back to the balance. */
const giveBack = (tx: Tx, { id, ownerId, amountPaise }: BeautyWithdrawal) =>
  postEntry(tx, { accountId: ownerId, amountPaise, kind: 'beauty.withdrawal-returned', reference: `beauty-withdrawal-returned:${id}` })
const moved = () => ApiError.conflict('This request was already answered. Load the list again.', 'WITHDRAWAL_MOVED')

/* ---------- Salon owner ---------- */

export async function ownerMoney(ownerId: string): Promise<OwnerMoneyDto> {
  const [balancePaise, { minWithdrawalPaise }, rows] = await Promise.all([
    balanceOf(ownerId), getSettings(), db.beautyWithdrawal.findMany({ where: { ownerId }, orderBy: { createdAt: 'desc' }, take: 100 }),
  ])
  return { balancePaise, minPaise: minWithdrawalPaise, requests: rows.map(toDto) }
}

export async function askWithdrawal(ownerId: string, { amountPaise, payTo }: AskWithdrawal) {
  const { minWithdrawalPaise } = await getSettings()
  if (amountPaise < minWithdrawalPaise) throw ApiError.validation({ amountPaise: `The least you can withdraw is Rs ${minWithdrawalPaise / 100}.` })
  if (!(await db.beautySalon.count({ where: { ownerId, status: 'approved' } }))) throw ApiError.conflict('Your salon is not approved yet.', 'NOT_ALLOWED')
  const sealed = seal(JSON.stringify(payTo), encryptionKey())
  const { id } = await db.$transaction(async (tx) => {
    await lockWallet(tx, ownerId)
    if (await tx.beautyWithdrawal.count({ where: { ownerId, status: { in: waiting } } })) {
      throw ApiError.conflict('Your last request is still waiting. You can ask again when it is paid or closed.', 'WITHDRAWAL_WAITING')
    }
    if ((await balanceOf(ownerId, tx)) < amountPaise) throw ApiError.validation({ amountPaise: 'This is more than your balance.' })
    const row = await tx.beautyWithdrawal.create({ data: { ownerId, amountPaise, payTo: sealed } })
    await postEntry(tx, { accountId: ownerId, amountPaise: -amountPaise, kind: 'beauty.withdrawal', reference: `beauty-withdrawal:${row.id}` })
    return row
  })
  // Where to pay is left out: more people read the audit log than these details are for.
  await recordAudit(ownerId, 'beauty.withdrawal.ask', entity, id, { amountPaise })
  return ownerMoney(ownerId)
}

/** The owner takes a request back that nobody has answered. */
export async function cancelWithdrawal(ownerId: string, id: string) {
  await db.$transaction(async (tx) => {
    const { count } = await tx.beautyWithdrawal.updateMany({ where: { id, ownerId, status: 'requested' }, data: { status: 'cancelled', decidedAt: new Date() } })
    if (!count) {
      if (!(await tx.beautyWithdrawal.count({ where: { id, ownerId } }))) throw ApiError.notFound('Request')
      throw moved()
    }
    await giveBack(tx, await tx.beautyWithdrawal.findUniqueOrThrow({ where: { id } }))
  })
  await recordAudit(ownerId, 'beauty.withdrawal.cancel', entity, id)
  return ownerMoney(ownerId)
}

/* ---------- Admin ---------- */

/** Name, phone and salons of owners, by account. */
async function ownersOf(ids: string[]) {
  const [accounts, salons] = await Promise.all([
    db.account.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, phone: true } }),
    db.beautySalon.findMany({ where: { ownerId: { in: ids } }, select: { ownerId: true, name: true, ownerName: true }, orderBy: { createdAt: 'asc' } }),
  ])
  return new Map(
    accounts.map(({ id, name, phone }) => {
      const own = salons.filter(({ ownerId }) => ownerId === id)
      return [id, { name: name || (own[0]?.ownerName ?? ''), phone, salons: own.map((salon) => salon.name) }]
    })
  )
}

export async function listWithdrawals(staffId: string, status?: BeautyWithdrawalState): Promise<AdminBeautyWithdrawalDto[]> {
  const rows = await db.beautyWithdrawal.findMany({ where: status ? { status } : {}, orderBy: { createdAt: 'desc' }, take: 300 })
  if (!rows.length) return []
  // Bank details are private, so every look is recorded.
  await recordAudit(staffId, 'beauty.withdrawal.list', entity)
  const [owners, key] = [await ownersOf(rows.map(({ ownerId }) => ownerId)), encryptionKey()]
  return rows.map((row) => {
    const { name = '', phone = '', salons = [] } = owners.get(row.ownerId) ?? {}
    return { ...toDto(row), owner: { name, phone }, salons, payTo: JSON.parse(open(row.payTo, key)) as PayTo }
  })
}

/** The status is checked in the statement that changes it, so two admins cannot both answer. */
export async function answerWithdrawal(staffId: string, id: string, answer: AnswerWithdrawal) {
  await db.$transaction(async (tx) => {
    const { count } = await tx.beautyWithdrawal.updateMany({
      where: { id, status: { in: withdrawalBefore(answer.to) } },
      data: {
        status: answer.to, decidedBy: staffId, decidedAt: new Date(),
        ...(answer.to === 'rejected' ? { reason: answer.reason } : answer.to === 'paid' ? { reference: answer.reference } : {}),
      },
    })
    if (!count) {
      const row = await tx.beautyWithdrawal.findUnique({ where: { id } })
      if (!row) throw ApiError.notFound('Request')
      if (answer.to === 'paid' && row.status === 'requested') throw ApiError.conflict('Approve this request before paying it.', 'WITHDRAWAL_MOVED')
      throw moved()
    }
    if (answer.to === 'rejected') await giveBack(tx, await tx.beautyWithdrawal.findUniqueOrThrow({ where: { id } }))
  })
  await recordAudit(staffId, `beauty.withdrawal.${answer.to}`, entity, id, answer.to === 'rejected' ? { reason: answer.reason } : {})
}

/** What each salon owner has earned, was paid and still has. */
export async function settlements(): Promise<SettlementDto[]> {
  const ownerIds = (await db.beautySalon.findMany({ distinct: ['ownerId'], select: { ownerId: true } })).map(({ ownerId }) => ownerId)
  const accountId = { in: ownerIds }
  const [owners, earned, balances, requests] = await Promise.all([
    ownersOf(ownerIds),
    db.walletEntry.groupBy({
      by: ['accountId'], where: { accountId, kind: { startsWith: 'beauty.' }, NOT: { kind: { startsWith: 'beauty.withdrawal' } } }, _sum: { amountPaise: true },
    }),
    db.walletEntry.groupBy({ by: ['accountId'], where: { accountId }, _sum: { amountPaise: true } }),
    db.beautyWithdrawal.groupBy({ by: ['ownerId', 'status'], where: { ownerId: accountId }, _sum: { amountPaise: true } }),
  ])
  const sums = (rows: { accountId: string; _sum: { amountPaise: number | null } }[]) => new Map(rows.map((row) => [row.accountId, row._sum.amountPaise ?? 0]))
  const [earnedOf, balance] = [sums(earned), sums(balances)]
  const asked = (id: string, states: string[]) =>
    requests.filter(({ ownerId, status }) => ownerId === id && states.includes(status)).reduce((total, { _sum }) => total + (_sum.amountPaise ?? 0), 0)
  return [...owners]
    .map(([ownerId, owner]) => ({
      ownerId, ...owner, earnedPaise: earnedOf.get(ownerId) ?? 0, requestedPaise: asked(ownerId, waiting), paidPaise: asked(ownerId, ['paid']),
      balancePaise: balance.get(ownerId) ?? 0,
    }))
    .sort((a, b) => b.balancePaise - a.balancePaise)
}
