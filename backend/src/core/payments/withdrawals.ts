import { Router } from 'express'
import { z } from 'zod'
import { decisionSchema } from '@contracts/accounts'
import {
  adjustWalletSchema,
  listCustomerWalletsSchema,
  withdrawalStatuses,
  withdrawSchema,
  type AdminWithdrawalDto,
  type CustomerWallets,
  type PayTo,
  type WalletDto,
  type Withdraw,
  type WithdrawalDto,
} from '@contracts/payments'
import { db } from '../../config/database'
import { env } from '../../config/env'
import { Prisma, type Account, type Withdrawal } from '../../generated/prisma/client'
import { ApiError } from '../../utils/ApiError'
import { parse } from '../../utils/parse'
import { recordAudit } from '../audit/audit'
import { accountOf, requireAccount } from '../auth/accounts'
import { staffOf } from '../auth/auth.routes'
import { open, seal } from '../settings/secret-box'
import { getCaptainRules } from './captain-wallet'
import { balanceOf, lockWallet, postEntry } from './wallet'

function encryptionKey() {
  if (!env.ENCRYPTION_KEY) throw new ApiError(503, 'Withdrawals are not available yet.', 'NO_ENCRYPTION_KEY')
  return env.ENCRYPTION_KEY
}

const toDto = (row: Withdrawal): WithdrawalDto => ({
  id: row.id,
  amountPaise: row.amountPaise,
  status: row.status as WithdrawalDto['status'],
  rejectionReason: row.rejectionReason,
  createdAt: row.createdAt.toISOString(),
})
const toAdminDto = (row: Withdrawal & { account: Account }): AdminWithdrawalDto => ({
  ...toDto(row),
  account: { name: row.account.name, phone: row.account.phone },
  payTo: JSON.parse(open(row.payTo, encryptionKey())) as PayTo,
})

async function wallet(accountId: string): Promise<WalletDto> {
  const latest = { where: { accountId }, orderBy: { createdAt: 'desc' }, take: 50 } as const
  const [balancePaise, entries, withdrawals] = await Promise.all([
    balanceOf(accountId),
    db.walletEntry.findMany(latest),
    db.withdrawal.findMany(latest),
  ])
  return {
    balancePaise,
    entries: entries.map(({ id, amountPaise, kind, note, createdAt }) => ({
      id, amountPaise, kind, note, createdAt: createdAt.toISOString(),
    })),
    withdrawals: withdrawals.map(toDto),
  }
}

async function customerWallets(query: unknown): Promise<CustomerWallets> {
  const { search, offset, limit } = parse(listCustomerWalletsSchema, query)
  const text = `%${(search ?? '').replace(/[\\%_]/g, '\\$&')}%`
  const where = search
    ? Prisma.sql`a.role = 'customer' AND (a.name ILIKE ${text} OR a.phone LIKE ${text})`
    : Prisma.sql`a.role = 'customer'`
  const [rows, total, held] = await Promise.all([
    db.$queryRaw<CustomerWallets['rows']>`
      SELECT a.id AS "id", a.name AS "name", a.phone AS "phone", COALESCE(SUM(w.amount_paise), 0)::float8 AS "balancePaise"
      FROM accounts a LEFT JOIN wallet_entries w ON w.account_id = a.id
      WHERE ${where}
      GROUP BY a.id
      ORDER BY "balancePaise" DESC, a.created_at DESC, a.id
      LIMIT ${limit} OFFSET ${offset}`,
    db.$queryRaw<[{ count: number }]>`SELECT COUNT(*)::int AS "count" FROM accounts a WHERE ${where}`,
    db.walletEntry.aggregate({ where: { account: { role: 'customer' } }, _sum: { amountPaise: true } }),
  ])
  return { rows, total: total[0].count, heldPaise: held._sum.amountPaise ?? 0 }
}

async function withdraw(accountId: string, { amountPaise, payTo }: Withdraw) {
  const { minWithdrawalPaise } = await getCaptainRules()
  if (amountPaise < minWithdrawalPaise) {
    throw ApiError.validation({ amountPaise: `The least you can withdraw is Rs ${minWithdrawalPaise / 100}.` })
  }
  const sealed = seal(JSON.stringify(payTo), encryptionKey())
  await db.$transaction(async (tx) => {
    await lockWallet(tx, accountId)
    if ((await balanceOf(accountId, tx)) < amountPaise) {
      throw ApiError.validation({ amountPaise: 'This is more than your balance.' })
    }
    const { id } = await tx.withdrawal.create({ data: { accountId, amountPaise, payTo: sealed } })
    await postEntry(tx, { accountId, amountPaise: -amountPaise, kind: 'withdrawal', reference: `withdrawal:${id}` })
  })
  return captainWallet(accountId)
}

const captainWallet = async (accountId: string): Promise<WalletDto> => ({ ...(await wallet(accountId)), captain: await getCaptainRules() })

/** Balance and history. Only a driver can ask for the money here: a customer uses it for the next ride, and a partner reads it to pay with it. */
export const walletRoutes = Router()
  .get('/', requireAccount('customer', 'driver', 'partner'), async (_req, res) => {
    const { id, role } = accountOf(res)
    res.json({ success: true, data: await (role === 'driver' ? captainWallet(id) : wallet(id)) })
  })
  .post('/withdrawals', requireAccount('driver'), async (req, res) => {
    res.status(201).json({ success: true, data: await withdraw(accountOf(res).id, parse(withdrawSchema, req.body)) })
  })

const idSchema = z.object({ id: z.uuid() })
const keySchema = z.object({ 'idempotency-key': z.string().min(8).max(100) })

/** The admin panel. The history of one person, and cash a driver handed in. */
export const adminWalletRoutes = Router()
  .get('/', async (req, res) => {
    res.json({ success: true, data: await customerWallets(req.query) })
  })
  .get('/:id', async (req, res) => {
    res.json({ success: true, data: await wallet(parse(idSchema, req.params).id) })
  })
  .post('/:id/adjustments', async (req, res) => {
    const { id } = parse(idSchema, req.params)
    const { amountPaise, note } = parse(adjustWalletSchema, req.body)
    const { 'idempotency-key': key } = parse(keySchema, req.headers)
    if (!(await db.account.findUnique({ where: { id } }))) throw ApiError.notFound('Account')
    await postEntry(db, { accountId: id, amountPaise, kind: 'adjustment', note, reference: `adjustment:${id}:${key}` })
    await recordAudit(staffOf(res).id, 'wallet.adjust', 'account', id, { amountPaise, note })
    res.status(201).json({ success: true, data: await wallet(id) })
  })

const listSchema = z.object({ status: z.enum(withdrawalStatuses).optional() })

/** The admin panel. Approving records that our team has sent the money; nothing is sent from here. */
export const adminWithdrawalRoutes = Router()
  .get('/', async (req, res) => {
    const rows = await db.withdrawal.findMany({
      where: parse(listSchema, req.query), include: { account: true }, orderBy: { createdAt: 'desc' }, take: 200,
    })
    // Bank details are private, so every look is recorded.
    if (rows.length) await recordAudit(staffOf(res).id, 'withdrawal.list', 'withdrawal')
    res.json({ success: true, data: rows.map(toAdminDto) })
  })
  .post('/:id/decision', async (req, res) => {
    const { id } = parse(idSchema, req.params)
    const answer = parse(decisionSchema, req.body)
    const isPaid = answer.decision === 'approve'
    await db.$transaction(async (tx) => {
      const { count } = await tx.withdrawal.updateMany({
        where: { id, status: 'pending' },
        data: {
          status: isPaid ? 'paid' : 'rejected', rejectionReason: isPaid ? '' : answer.reason,
          decidedBy: staffOf(res).id, decidedAt: new Date(),
        },
      })
      if (!count) throw ApiError.conflict('This request was already answered.', 'ALREADY_DECIDED')
      if (isPaid) return
      const { accountId, amountPaise } = await tx.withdrawal.findUniqueOrThrow({ where: { id } })
      await postEntry(tx, { accountId, amountPaise, kind: 'withdrawal.returned', reference: `withdrawal-returned:${id}` })
    })
    await recordAudit(staffOf(res).id, `withdrawal.${answer.decision}`, 'withdrawal', id)
    res.json({ success: true, data: null })
  })
