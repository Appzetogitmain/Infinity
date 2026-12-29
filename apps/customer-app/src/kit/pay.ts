import { useEffect, useState } from 'react'
import RazorpayCheckout from 'react-native-razorpay'
import { z } from 'zod'
import { paymentModesSchema, type PaymentModes } from '@shared/contracts/payment-modes'
import { paymentStartSchema, walletSchema } from '@shared/contracts/payments'
import type { PaymentStart } from '@shared/contracts/payments'
import { api } from '../api'

const allOn: PaymentModes = { online: true, cash: true, wallet: true }

/** The ways to pay the admin allows. All of them until the server answers: it refuses the others anyway. */
export function usePaymentModes() {
  const [modes, setModes] = useState(allOn)
  useEffect(() => {
    api('/payment-modes', paymentModesSchema).then(setModes, () => {})
  }, [])
  return modes
}

/** The chosen way, or the first allowed one when the chosen one is switched off. */
export const allowedWay = <Way extends string>(chosen: Way, ways: readonly Way[], isOn: (way: Way) => boolean): Way =>
  isOn(chosen) ? chosen : (ways.find(isOn) ?? chosen)

/** Opens the payment screen. The server checks the result; a closed app is covered by Razorpay's own message to it. */
export async function pay({ keyId, providerOrderId, amountPaise }: PaymentStart, phone: string) {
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

/** Asks the server for a payment of an order. Fails when online payment is not set up or the order needs no payment. */
export const startPayment = (orderId: string) => api('/payments', paymentStartSchema, { body: { orderId }, method: 'POST' })

export const payOnline = async (orderId: string, phone: string) => pay(await startPayment(orderId), phone)

export const payFromBalance = (orderId: string) =>
  api('/payments/wallet', z.null(), { body: { orderId }, method: 'POST' })

/** The one wallet of the customer: its balance and latest entries. Every module pays from it. */
export const fetchWallet = () => api('/wallet', walletSchema)

export const addMoney = async (amountPaise: number, phone: string) =>
  pay(await api('/payments/top-up', paymentStartSchema, { body: { amountPaise }, method: 'POST' }), phone)
