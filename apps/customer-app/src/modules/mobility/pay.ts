import RazorpayCheckout from 'react-native-razorpay'
import { z } from 'zod'
import { paymentStartSchema } from '@shared/contracts/payments'
import type { PaymentStart } from '@shared/contracts/payments'
import { api } from '../../api'

/** Opens the payment screen. The server checks the result; a closed app is covered by Razorpay's own message to it. */
async function pay({ keyId, providerOrderId, amountPaise }: PaymentStart, phone: string) {
  const paid = await RazorpayCheckout.open({
    amount: amountPaise,
    currency: 'INR',
    key: keyId,
    name: 'Infinity',
    order_id: providerOrderId,
    prefill: { contact: phone },
  }).catch(() => {
    throw new Error('The payment was not finished. Nothing is lost: you can try again.')
  })
  await api('/payments/confirm', z.null(), {
    body: {
      providerOrderId: paid.razorpay_order_id,
      providerPaymentId: paid.razorpay_payment_id,
      signature: paid.razorpay_signature,
    },
    method: 'POST',
  })
}

export const payOnline = async (orderId: string, phone: string) =>
  pay(await api('/payments', paymentStartSchema, { body: { orderId }, method: 'POST' }), phone)

export const payFromBalance = (orderId: string) =>
  api('/payments/wallet', z.null(), { body: { orderId }, method: 'POST' })

export const addMoney = async (amountPaise: number, phone: string) =>
  pay(await api('/payments/top-up', paymentStartSchema, { body: { amountPaise }, method: 'POST' }), phone)
