import { z } from 'zod'

/** Contracts for online payments (Razorpay) and the balance of customers and drivers. Money is whole paise. */
export const payOrderSchema = z.object({ orderId: z.uuid() })
export const topUpSchema = z.object({
  amountPaise: z.number().int().min(1_000, 'Add at least Rs 10.').max(5_000_000, 'Add at most Rs 50,000.'),
})

/** What the Razorpay screen in the app needs. */
export const paymentStartSchema = z.object({
  keyId: z.string(),
  providerOrderId: z.string(),
  amountPaise: z.number().int(),
})
export type PaymentStart = z.infer<typeof paymentStartSchema>

/** What Razorpay gives the app after paying. The server checks the signature before it believes it. */
export const confirmPaymentSchema = z.object({
  providerOrderId: z.string().min(1).max(100),
  providerPaymentId: z.string().min(1).max(100),
  signature: z.string().regex(/^[0-9a-f]{64}$/i, 'This payment cannot be checked.'),
})
export type ConfirmPayment = z.infer<typeof confirmPaymentSchema>

export const payToSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('upi'),
    upiId: z.string().trim().max(100).regex(/^[\w.-]{2,}@[a-zA-Z][\w.-]+$/, 'Enter a valid UPI ID.'),
  }),
  z.object({
    type: z.literal('bank'),
    name: z.string().trim().min(2, 'Enter the account name.').max(80),
    accountNumber: z.string().regex(/^\d{9,18}$/, 'Enter a valid account number.'),
    ifsc: z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Enter a valid IFSC code.'),
  }),
])
export type PayTo = z.infer<typeof payToSchema>

export const MIN_WITHDRAWAL_PAISE = 10_000
export const withdrawSchema = z.object({
  amountPaise: z.number().int().min(MIN_WITHDRAWAL_PAISE, 'The least you can withdraw is Rs 100.').max(10_000_000),
  payTo: payToSchema,
})
export type Withdraw = z.infer<typeof withdrawSchema>

export const withdrawalStatuses = ['pending', 'paid', 'rejected'] as const
const withdrawalSchema = z.object({
  id: z.uuid(),
  amountPaise: z.number().int(),
  status: z.enum(withdrawalStatuses),
  rejectionReason: z.string(),
  createdAt: z.iso.datetime(),
})
export const adminWithdrawalSchema = withdrawalSchema.extend({
  account: z.object({ name: z.string(), phone: z.string() }),
  payTo: payToSchema,
})
export type WithdrawalDto = z.infer<typeof withdrawalSchema>
export type AdminWithdrawalDto = z.infer<typeof adminWithdrawalSchema>

export const walletSchema = z.object({
  /** Below zero is what a driver owes from cash rides. */
  balancePaise: z.number().int(),
  entries: z.array(
    z.object({ id: z.uuid(), amountPaise: z.number().int(), kind: z.string(), note: z.string(), createdAt: z.iso.datetime() })
  ),
  withdrawals: z.array(withdrawalSchema),
})
export type WalletDto = z.infer<typeof walletSchema>

/** Cash a driver handed in, or a correction. Above zero is added to the balance. */
export const adjustWalletSchema = z.object({
  amountPaise: z.number().int().min(-10_000_000).max(10_000_000).refine((paise) => paise !== 0, 'Enter an amount.'),
  note: z.string().trim().min(3, 'Enter a reason.').max(200),
})
