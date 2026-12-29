import { randomUUID } from 'node:crypto'
import { raw, Router } from 'express'
import { z } from 'zod'
import { confirmPaymentSchema, payOrderSchema, topUpSchema, type PaymentStart } from '@contracts/payments'
import { db } from '../../config/database'
import type { Prisma } from '../../generated/prisma/client'
import { ApiError } from '../../utils/ApiError'
import { parse } from '../../utils/parse'
import { accountOf, requireAccount } from '../auth/accounts'
import { assertPaymentMode } from '../settings/payment-modes'
import { createProviderOrder, isPaymentSigned, isWebhookSigned } from './razorpay'
import { balanceOf, lockWallet, postEntry } from './wallet'

type Tx = Prisma.TransactionClient

/** What a module tells the payments about its orders. */
type Payable = {
  /** What is to be paid now. Throws when the order cannot be paid now. */
  amountDue: (tx: Tx, orderId: string) => Promise<number>
  /** Saves that this much was paid. False when it was not needed any more: the money then goes to the balance. */
  onPaid: (tx: Tx, orderId: string, amountPaise: number) => Promise<boolean>
}
const payables = new Map<string, Payable>()
export const registerPayable = (module: string, payable: Payable) => void payables.set(module, payable)

const payableOf = (module: string) => {
  const payable = payables.get(module)
  if (!payable) throw ApiError.conflict('This order cannot be paid online.', 'NOT_PAYABLE')
  return payable
}

async function ownOrder(customerId: string, orderId: string) {
  const order = await db.order.findFirst({ where: { id: orderId, customerId } })
  if (!order) throw ApiError.notFound('Order')
  return order
}

/** A way to pay that the admin switched off takes no new orders. What is already done must still be payable. */
async function mustTake(mode: 'online' | 'wallet', status: string) {
  if (status !== 'completed') await assertPaymentMode(mode)
}

async function start(accountId: string, amountPaise: number, orderId?: string): Promise<PaymentStart> {
  const { keyId, providerOrderId } = await createProviderOrder(amountPaise, orderId ?? accountId)
  await db.payment.create({ data: { accountId, orderId, amountPaise, providerOrderId } })
  return { keyId, providerOrderId, amountPaise }
}

/** Books a checked payment. The app and the webhook both report it; only the first one counts. */
export async function markPaid(providerOrderId: string, providerPaymentId: string) {
  await db.$transaction(async (tx) => {
    const { count } = await tx.payment.updateMany({
      where: { providerOrderId, status: 'created' },
      data: { status: 'paid', providerPaymentId, paidAt: new Date() },
    })
    if (!count) return
    const { id, accountId, amountPaise, orderId, order } = await tx.payment.findUniqueOrThrow({
      where: { providerOrderId },
      include: { order: true },
    })
    const isUsed = orderId && order && (await payableOf(order.module).onPaid(tx, orderId, amountPaise))
    if (isUsed) return
    // Money that was added on purpose, or that came twice or too late. It stays with the person who paid.
    await postEntry(tx, { accountId, amountPaise, kind: orderId ? 'refund' : 'topup', reference: `payment:${id}` })
  })
}

async function payFromWallet(accountId: string, orderId: string) {
  const { module, status } = await ownOrder(accountId, orderId)
  await mustTake('wallet', status)
  const payable = payableOf(module)
  await db.$transaction(async (tx) => {
    await lockWallet(tx, accountId)
    const amountPaise = await payable.amountDue(tx, orderId)
    if ((await balanceOf(accountId, tx)) < amountPaise) {
      throw ApiError.conflict('Your balance is too low. Add money first.', 'BALANCE_TOO_LOW')
    }
    await postEntry(tx, { accountId, amountPaise: -amountPaise, kind: 'payment', reference: `pay:${randomUUID()}` })
    if (!(await payable.onPaid(tx, orderId, amountPaise))) {
      throw ApiError.conflict('This is already paid.', 'ALREADY_PAID')
    }
  })
}

/** Customers pay their orders, and partners what they order from another business, such as storage. Adding money is also for drivers, who pay what they owe from cash rides. */
export const paymentRoutes = Router()
  .post('/', requireAccount('customer', 'partner'), async (req, res) => {
    const { orderId } = parse(payOrderSchema, req.body)
    const { id } = accountOf(res)
    const { module, status } = await ownOrder(id, orderId)
    await mustTake('online', status)
    res.status(201).json({ success: true, data: await start(id, await payableOf(module).amountDue(db, orderId), orderId) })
  })
  .post('/wallet', requireAccount('customer', 'partner'), async (req, res) => {
    await payFromWallet(accountOf(res).id, parse(payOrderSchema, req.body).orderId)
    res.json({ success: true, data: null })
  })
  .post('/top-up', requireAccount('customer', 'driver'), async (req, res) => {
    const { amountPaise } = parse(topUpSchema, req.body)
    res.status(201).json({ success: true, data: await start(accountOf(res).id, amountPaise) })
  })
  .post('/confirm', requireAccount('customer', 'driver', 'partner'), async (req, res) => {
    const { providerOrderId, providerPaymentId, signature } = parse(confirmPaymentSchema, req.body)
    const mine = await db.payment.findFirst({ where: { providerOrderId, accountId: accountOf(res).id } })
    if (!mine) throw ApiError.notFound('Payment')
    if (!(await isPaymentSigned(providerOrderId, providerPaymentId, signature))) {
      throw new ApiError(400, 'This payment cannot be checked.', 'PAYMENT_NOT_VERIFIED')
    }
    await markPaid(providerOrderId, providerPaymentId)
    res.json({ success: true, data: null })
  })

const capturedSchema = z.object({
  event: z.literal('payment.captured'),
  payload: z.object({ payment: z.object({ entity: z.object({ id: z.string(), order_id: z.string() }) }) }),
})

/** Razorpay calls this, so a payment also counts when the app was closed. Mounted before the JSON reader. */
export const paymentWebhook = Router().post('/', raw({ type: () => true, limit: '100kb' }), async (req, res) => {
  const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
  if (!(await isWebhookSigned(body, String(req.headers['x-razorpay-signature'] ?? '')))) {
    throw new ApiError(400, 'Wrong signature.', 'WRONG_SIGNATURE')
  }
  const event = capturedSchema.safeParse(JSON.parse(body.toString()))
  if (event.success) {
    const { id, order_id: orderId } = event.data.payload.payment.entity
    await markPaid(orderId, id)
  }
  res.json({ success: true, data: null })
})
