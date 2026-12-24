import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { logger } from '../../config/logger'
import { ApiError } from '../../utils/ApiError'
import { getAppSettings } from '../settings/app-settings'

const URL = 'https://api.razorpay.com/v1/orders'
const unavailable = () => new ApiError(503, 'Online payment is not available. Please pay in cash.', 'PAYMENT_UNAVAILABLE')

/** The keys of the mode chosen in the developer panel. */
async function razorpayKeys() {
  const { keys } = await getAppSettings()
  const value = (name: string) => keys[name]?.value ?? ''
  const mode = value('RAZORPAY_MODE').toLowerCase() === 'live' ? 'LIVE' : 'TEST'
  return {
    id: value(`RAZORPAY_${mode}_KEY_ID`),
    secret: value(`RAZORPAY_${mode}_KEY_SECRET`),
    webhookSecret: value('RAZORPAY_WEBHOOK_SECRET'),
  }
}

const isSigned = (text: string | Buffer, signature: string, secret: string) => {
  if (!secret) return false
  const expected = createHmac('sha256', secret).update(text).digest()
  const given = Buffer.from(signature, 'hex')
  return given.length === expected.length && timingSafeEqual(given, expected)
}

export async function createProviderOrder(amountPaise: number, receipt: string) {
  const { id, secret } = await razorpayKeys()
  if (!id || !secret) throw unavailable()
  try {
    const response = await fetch(URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) throw new Error(`Razorpay answered ${response.status}`)
    const order = z.object({ id: z.string().min(1), amount: z.literal(amountPaise) }).parse(await response.json())
    return { keyId: id, providerOrderId: order.id }
  } catch (error) {
    logger.error({ error: (error as Error).message }, 'Could not start a payment')
    throw unavailable()
  }
}

/** The proof the app gets after paying. Only Razorpay and our server know the secret. */
export const isPaymentSigned = async (providerOrderId: string, providerPaymentId: string, signature: string) =>
  isSigned(`${providerOrderId}|${providerPaymentId}`, signature, (await razorpayKeys()).secret)

/** The exact bytes of a webhook call are signed, so check them before reading. */
export const isWebhookSigned = async (body: Buffer, signature: string) =>
  isSigned(body, signature, (await razorpayKeys()).webhookSecret)
