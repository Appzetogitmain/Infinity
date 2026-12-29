import { appointmentSchema } from '@shared/contracts/healthcare'
import { ApiRequestError } from '@shared/contracts/http'
import { api } from '../../api'
import { pay, startPayment } from '../../kit/pay'

/** The payment screen closed well, but the answer of our server is missing or a refusal. The money may be gone. */
const wasNotReported = (error: unknown) => error instanceof ApiRequestError || (error instanceof Error && error.cause !== undefined)

/** Opens the payment screen. Someone whose money may have left is told not to pay twice. */
export async function payOnline(id: string, phone: string) {
  const start = await startPayment(id)
  try {
    await pay(start, phone)
  } catch (error) {
    if (!wasNotReported(error)) throw error
    // Only the answer may have been lost: then the server has the payment.
    const now = await api(`/healthcare/appointments/${id}`, appointmentSchema).catch(() => undefined)
    if (now && now.duePaise < start.amountPaise) return
    throw new Error('We could not confirm your payment yet. If money was taken, please do not pay again: contact support.', { cause: error })
  }
}
