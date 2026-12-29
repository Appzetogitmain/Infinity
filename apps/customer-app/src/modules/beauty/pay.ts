import { ApiRequestError } from '@shared/contracts/http'
import { z } from 'zod'
import { api } from '../../api'
import { pay, payFromBalance, startPayment } from '../../kit/pay'
import { reasonOf } from './store'

type Kind = 'appointments' | 'sales'
const dueSchema = z.object({ duePaise: z.number() })

/** The payment screen closed well, but the answer of our server is missing or a refusal. The money may be gone. */
const wasNotReported = (error: unknown) =>
  error instanceof ApiRequestError || (error instanceof Error && error.cause !== undefined)

/** Opens the payment screen for a visit or a purchase. Someone whose money may have left is told not to pay twice. */
export async function payOnline(kind: Kind, id: string, phone: string) {
  const start = await startPayment(id)
  try {
    await pay(start, phone)
  } catch (error) {
    if (!wasNotReported(error)) throw error
    // Only the answer may have been lost: then the server has the payment.
    const now = await api(`/beauty/${kind}/${id}`, dueSchema).catch(() => undefined)
    if (now && now.duePaise < start.amountPaise) return
    throw new Error('We could not confirm your payment yet. If money was taken, please do not pay again: contact support.', { cause: error })
  }
}

/** Pays right after booking or buying. The order is kept, so a failure is not thrown: its page shows this reason and a button to try again. */
export async function payFirstTime(kind: Kind, id: string, phone: string, way: 'online' | 'wallet') {
  try {
    await (way === 'wallet' ? payFromBalance(id) : payOnline(kind, id, phone))
    return undefined
  } catch (error) {
    return reasonOf(error)
  }
}
