import { z } from 'zod'

/**
 * A seller asks to be paid what is due to one of their stores, and an admin answers.
 * The app moves no money: the admin pays outside it and marks the request as paid.
 *
 * The admin decides which ways to be paid exist ("withdrawal methods"), and what a seller fills in for each.
 * What a seller fills in is private: only that seller and an admin read it.
 */

const text = (max: number) => z.string().trim().max(max)
const money = z.number().int()

/* ---------- Withdrawal methods (admin) ---------- */

/** "digits" is a number that is not counted with, such as an account number: spaces are dropped. */
export const methodFieldTypes = ['text', 'digits', 'email', 'phone'] as const
export type MethodFieldType = (typeof methodFieldTypes)[number]

export const methodFieldSchema = z.object({
  name: text(40).min(2, 'Enter the name of the field.'),
  type: z.enum(methodFieldTypes).default('text'),
  placeholder: text(60).default(''),
  isRequired: z.boolean().default(true),
})
export type MethodField = z.infer<typeof methodFieldSchema>

export const withdrawMethodInputSchema = z
  .object({
    name: text(40).min(2, 'Enter the name of the method.'),
    fields: z
      .array(methodFieldSchema)
      .min(1, 'Add at least one field.')
      .max(8, 'A method can have at most 8 fields.')
      .refine((fields) => new Set(fields.map((f) => f.name.toLowerCase())).size === fields.length, 'Two fields have the same name.'),
    isActive: z.boolean().default(true),
    /** Chosen first in the seller's form. Only one method is. */
    isDefault: z.boolean().default(false),
  })
  .refine((m) => m.isActive || !m.isDefault, { path: ['isDefault'], message: 'A method that is switched off cannot be the default.' })
export type WithdrawMethodInput = z.infer<typeof withdrawMethodInputSchema>

export const withdrawMethodSchema = z.object({ ...withdrawMethodInputSchema.shape, id: z.uuid() })
export type WithdrawMethodDto = z.infer<typeof withdrawMethodSchema>

/* ---------- The rule for sellers (admin) ---------- */

export const sellerWithdrawalSettingsSchema = z
  .object({
    /** The smallest payout a seller can ask for. */
    minWithdrawalPaise: money.min(0).max(100_000_000, 'This amount is too high.').default(0),
  })
  .strict()
export type SellerWithdrawalSettings = z.infer<typeof sellerWithdrawalSettingsSchema>

/* ---------- Requests ---------- */

/**
 * "requested" waits for an admin. "approved" waits for the payment. Both are open: a store has one open request
 * at a time. "paid", "rejected" and "cancelled" are final.
 */
export const withdrawalStatuses = ['requested', 'approved', 'paid', 'rejected', 'cancelled'] as const
export type WithdrawalStatus = (typeof withdrawalStatuses)[number]

/** What the seller sends. `details` holds one value for each field of the method, by the field's name. */
export const withdrawalInputSchema = z.object({
  amountPaise: money.min(1, 'Enter an amount above zero.').max(2_000_000_000, 'This amount is too high.'),
  methodId: z.uuid('Choose how you want to be paid.'),
  details: z.record(z.string().max(40), text(120)),
  note: text(300).default(''),
})
export type WithdrawalInput = z.infer<typeof withdrawalInputSchema>

/** Where to pay, as it was filled in. It stays the same when the method is changed later. */
export const payToSchema = z.object({
  method: z.string(),
  details: z.array(z.object({ name: z.string(), value: z.string() })),
})
export type PayTo = z.infer<typeof payToSchema>

export const withdrawalSchema = z.object({
  id: z.uuid(),
  amountPaise: money,
  status: z.enum(withdrawalStatuses),
  payTo: payToSchema,
  note: z.string(),
  rejectionReason: z.string(),
  createdAt: z.iso.datetime(),
  /** When an admin approved or rejected it. */
  decidedAt: z.iso.datetime().nullable(),
  /** Only when it is paid. */
  paidAt: z.iso.datetime().nullable(),
  /** The bank or UPI number of the payment. */
  reference: z.string(),
})
export type WithdrawalDto = z.infer<typeof withdrawalSchema>

/** How a store stands, counted from its very first order. */
export const storeBalanceSchema = z.object({
  /** The products of delivered orders less the commission. */
  earnedPaise: money,
  /** What customers paid in cash on orders the store delivered itself, so it already holds this money. */
  cashPaise: money,
  /** Requests that were paid. */
  paidPaise: money,
  /** earned - cash - paid, never below zero. */
  duePaise: money,
})
export type StoreBalance = z.infer<typeof storeBalanceSchema>

/** Everything a seller's "Withdraw" page needs. */
export const withdrawalOverviewSchema = z.object({
  ...storeBalanceSchema.shape,
  /** The most a new request can ask for. 0 while another one waits. */
  availablePaise: money,
  minWithdrawalPaise: money,
  /** The methods that are switched on, the default first. */
  methods: z.array(withdrawMethodSchema),
  /** The newest first. At most 200. */
  requests: z.array(withdrawalSchema),
})
export type WithdrawalOverview = z.infer<typeof withdrawalOverviewSchema>

/* ---------- Answers (admin) ---------- */

export const listWithdrawalsSchema = z.object({ status: z.enum(withdrawalStatuses).optional() })
export const rejectWithdrawalSchema = z.object({ reason: text(300).min(3, 'Say why, so the seller knows.') })
export const payWithdrawalSchema = z.object({ reference: text(80).default('') })

export const adminWithdrawalSchema = z.object({
  ...withdrawalSchema.shape,
  storeId: z.uuid(),
  storeName: z.string(),
  storePhone: z.string(),
  /** What is due to the store right now, whatever this request asks for. */
  duePaise: money,
  /** The staff member who approved or rejected it. Empty before that. */
  decidedByName: z.string(),
  /** An admin wrote this payment down on Seller Settlements. No seller asked for it. */
  isRecorded: z.boolean(),
})
export type AdminWithdrawalDto = z.infer<typeof adminWithdrawalSchema>

/* ---------- Settlements (admin) ---------- */

export const sellerSettlementSchema = z.object({
  ...storeBalanceSchema.shape,
  id: z.uuid(),
  name: z.string(),
  phone: z.string(),
  /** Delivered orders. */
  orders: money,
  /** Asked for in a request that is not answered or paid yet. */
  waitingPaise: money,
})
export type SellerSettlement = z.infer<typeof sellerSettlementSchema>

export const sellerPaymentMethods = ['bank', 'upi', 'cash'] as const

/** A payment an admin made outside the app, without a request. */
export const sellerPaymentSchema = z.object({
  /** Made by the panel. Sending the same one again writes nothing more. */
  id: z.uuid(),
  amountPaise: money.min(1, 'Enter an amount above zero.').max(2_000_000_000, 'This amount is too high.'),
  method: z.enum(sellerPaymentMethods),
  reference: text(80).default(''),
  note: text(300).default(''),
})
export type SellerPayment = z.infer<typeof sellerPaymentSchema>
