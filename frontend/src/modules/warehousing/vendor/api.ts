import { paymentModesSchema } from '@shared/contracts/payment-modes'
import { useCallback, useState } from 'react'
import type { z } from 'zod'
import { paymentStartSchema, walletSchema } from '@shared/contracts/payments'
import { z as zod } from 'zod'
import { vendorApi, vendorUpload } from '../../../vendor/session'

type Options = Parameters<typeof vendorApi>[2]
const base = '/warehousing/partner'

export const partnerApi = <T extends z.ZodType>(path: string, schema: T, options?: Options) => vendorApi(`${base}${path}`, schema, options)
export const sellerApi = <T extends z.ZodType>(path: string, schema: T, options?: Options) => vendorApi(`${base}/seller${path}`, schema, options)
/** The API of one warehouse. Stable between renders. */
export const useWarehouseApi = (id: string) => useCallback(<T extends z.ZodType>(path: string, schema: T, options?: Options) => vendorApi(`${base}/warehouses/${id}${path}`, schema, options), [id])
export type WarehouseApi = ReturnType<typeof useWarehouseApi>
export const post = (body: unknown = {}): Options => ({ method: 'POST', body })
export const uploadPhoto = (file: File) => vendorUpload(`${base}/photos`, file)

/** The number of the next scan. It changes only after a scan was saved, so trying again never counts twice. */
export function useScanId() {
  const [scanId, setScanId] = useState<string>(() => crypto.randomUUID())
  return [scanId, () => setScanId(crypto.randomUUID())] as const
}

/* ---------- Paying a deposit ---------- */

type Paid = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }
type Checkout = new (options: Record<string, unknown>) => { open: () => void }
const SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js'

const loadCheckout = () =>
  new Promise<Checkout>((resolve, reject) => {
    const ready = () => (window as unknown as { Razorpay?: Checkout }).Razorpay
    const found = ready()
    if (found) return resolve(found)
    const script = document.createElement('script')
    const fail = () => {
      script.remove()
      reject(new Error('The payment page could not open. Check your internet and try again.'))
    }
    script.src = SCRIPT
    script.onload = () => {
      const checkout = ready()
      if (checkout) resolve(checkout)
      else fail()
    }
    script.onerror = fail
    document.head.append(script)
  })

/** Opens the payment window of Razorpay. The server checks the result before it believes it. */
export async function payOnline(orderId: string, phone: string) {
  const { keyId, providerOrderId, amountPaise } = await vendorApi('/payments', paymentStartSchema, post({ orderId }))
  const Razorpay = await loadCheckout()
  const paid = await new Promise<Paid>((resolve, reject) => {
    new Razorpay({
      key: keyId, order_id: providerOrderId, amount: amountPaise, currency: 'INR', name: 'Infinity', prefill: { contact: phone }, handler: resolve,
      modal: { ondismiss: () => reject(new Error('The payment was not finished. You can try again.')) },
    }).open()
  })
  await vendorApi('/payments/confirm', zod.null(), post({ providerOrderId: paid.razorpay_order_id, providerPaymentId: paid.razorpay_payment_id, signature: paid.razorpay_signature }))
}
export const payFromBalance = (orderId: string) => vendorApi('/payments/wallet', zod.null(), post({ orderId }))
/** The ways to pay that an admin left on. */
export const fetchModes = () => vendorApi('/payment-modes', paymentModesSchema)
export const fetchBalance = async () => (await vendorApi('/wallet', walletSchema)).balancePaise
