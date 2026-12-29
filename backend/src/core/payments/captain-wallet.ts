import { Router } from 'express'
import { z } from 'zod'
import {
  captainMoneySchema,
  captainRulesSchema,
  type CaptainMoney,
  type CaptainRules,
  type CaptainWallets,
} from '@contracts/payments'
import { db } from '../../config/database'
import type { Prisma } from '../../generated/prisma/client'
import { ApiError } from '../../utils/ApiError'
import { parse } from '../../utils/parse'
import { recordAudit } from '../audit/audit'
import { staffOf } from '../auth/auth.routes'
import { getAppSetting, saveAppSettings } from '../settings/app-settings'
import { balanceOf, lockWallet, postEntry } from './wallet'

/**
 * One wallet for each captain, for every job. Above zero are earnings to pay out. Below zero is cash
 * they hold for us, and above the limit they get no new jobs.
 */

const row = 'CAPTAIN_WALLET'

export async function getCaptainRules(): Promise<CaptainRules> {
  const saved = await getAppSetting(row)
  if (saved) return captainRulesSchema.parse(JSON.parse(saved))
  // Until the rules are first saved, the limit that was set for rides still holds.
  const rides = await db.taxiSetting.findUnique({ where: { key: 'default' } })
  return captainRulesSchema.parse({ cashLimitPaise: (rides?.value as { maxDriverDebtPaise?: number } | null)?.maxDriverDebtPaise })
}

/** Of these captains, the ones who hold more cash than the limit. */
export async function overCashLimit(accountIds: string[]) {
  if (!accountIds.length) return []
  const { cashLimitPaise } = await getCaptainRules()
  if (!cashLimitPaise) return []
  const rows = await db.walletEntry.groupBy({
    by: ['accountId'],
    where: { accountId: { in: accountIds } },
    _sum: { amountPaise: true },
    having: { amountPaise: { _sum: { lt: -cashLimitPaise } } },
  })
  return rows.map(({ accountId }) => accountId)
}

type Delivery = { driverId: string; orderId: string; payPaise: number; cashPaise: number }

/** A captain delivered an order: the pay is theirs and the cash they took is ours. Booked once for each order. */
export const postDelivery = (tx: Prisma.TransactionClient, { driverId, orderId, payPaise, cashPaise }: Delivery) =>
  postEntry(tx, {
    accountId: driverId,
    amountPaise: payPaise - cashPaise,
    kind: cashPaise ? 'delivery.cash' : 'delivery.pay',
    reference: `delivery:${orderId}`,
  })

/* ---------- The admin panel ---------- */

async function list(): Promise<CaptainWallets> {
  const drivers = await db.driver.findMany({ select: { accountId: true, account: { select: { name: true, phone: true } } } })
  const accountId = { in: drivers.map((driver) => driver.accountId) }
  const [rules, balances, requests] = await Promise.all([
    getCaptainRules(),
    db.walletEntry.groupBy({ by: ['accountId'], where: { accountId }, _sum: { amountPaise: true } }),
    db.withdrawal.groupBy({ by: ['accountId'], where: { accountId, status: 'pending' }, _sum: { amountPaise: true } }),
  ])
  const sumOf = (rows: { accountId: string; _sum: { amountPaise: number | null } }[]) =>
    new Map(rows.map((entry) => [entry.accountId, entry._sum.amountPaise ?? 0]))
  const balanceBy = sumOf(balances)
  const requestedBy = sumOf(requests)
  const rows = drivers.map(({ accountId: id, account }) => {
    const balancePaise = balanceBy.get(id) ?? 0
    return {
      id,
      name: account.name,
      phone: account.phone,
      balancePaise,
      requestedPaise: requestedBy.get(id) ?? 0,
      isBlocked: rules.cashLimitPaise > 0 && -balancePaise > rules.cashLimitPaise,
    }
  })
  // Who holds the most cash comes first.
  return { rules, rows: rows.sort((a, b) => a.balancePaise - b.balancePaise || a.name.localeCompare(b.name)) }
}

/** Cash a captain handed in, or earnings paid to them without a request. `key` makes a repeat change nothing. */
async function record(staffId: string, accountId: string, input: CaptainMoney, key: string) {
  if (!(await db.driver.count({ where: { accountId } }))) throw ApiError.notFound('Captain')
  const isCash = input.type === 'cash_received'
  const reference = `${input.type}:${accountId}:${key}`
  await db.$transaction(async (tx) => {
    await lockWallet(tx, accountId)
    if (await tx.walletEntry.count({ where: { reference } })) return
    const balance = await balanceOf(accountId, tx)
    if (input.amountPaise > (isCash ? -balance : balance)) {
      throw ApiError.validation({ amountPaise: isCash ? 'This is more than the cash they hold.' : 'This is more than their earnings.' })
    }
    await postEntry(tx, {
      accountId,
      amountPaise: isCash ? input.amountPaise : -input.amountPaise,
      kind: isCash ? 'cash.received' : 'payout',
      note: input.note,
      reference,
    })
  })
  await recordAudit(staffId, `captain.${input.type}`, 'account', accountId, input)
}

async function saveRules(rules: CaptainRules, staffId: string) {
  await saveAppSettings({ [row]: JSON.stringify(rules) }, staffId)
  await recordAudit(staffId, 'captain.wallet-rules', 'setting', row, rules)
  return rules
}

const idSchema = z.object({ id: z.uuid() })
const keySchema = z.object({ 'idempotency-key': z.string().min(8).max(100) })

export const adminCaptainWalletRoutes = Router()
  .get('/', async (_req, res) => {
    res.json({ success: true, data: await list() })
  })
  .put('/rules', async (req, res) => {
    res.json({ success: true, data: await saveRules(parse(captainRulesSchema, req.body), staffOf(res).id) })
  })
  .post('/:id', async (req, res) => {
    const { id } = parse(idSchema, req.params)
    const { 'idempotency-key': key } = parse(keySchema, req.headers)
    await record(staffOf(res).id, id, parse(captainMoneySchema, req.body), key)
    res.status(201).json({ success: true, data: null })
  })
