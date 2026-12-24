import { z } from 'zod'
import { payoutMethods } from './index'

/**
 * A restaurant asks to be paid what is due to it, and an admin answers.
 * The app moves no money: the admin pays outside it and marks the request as paid, which adds the payout to
 * the ledger. The bank or UPI details typed with a request are private: only its owner and an admin read them.
 *
 * Also here: the owner's month summary of sales and tax.
 */

/**
 * "requested" waits for an admin. "approved" waits for the payment. Both are open: they hold their amount back
 * from the next request. "paid", "rejected" and "cancelled" are final.
 */
export const withdrawalStatuses = ['requested', 'approved', 'paid', 'rejected', 'cancelled'] as const
export type WithdrawalStatus = (typeof withdrawalStatuses)[number]

const text = (max: number) => z.string().trim().max(max)
const money = z.number().int()
const day = z.iso.date()

/* ---------- Where to pay ---------- */

/** Spaces typed between groups of digits are dropped: "1234 5678 9012" is one number. */
const accountNumber = z
  .string()
  .transform((value) => value.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^\d{9,18}$/, 'Enter the account number: 9 to 18 digits.'))

/** Four letters of the bank, a zero, six letters or digits of the branch. */
const ifsc = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Enter the 11-character IFSC, such as HDFC0001234.')

const upiId = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9._-]{1,254}@[a-z][a-z0-9]{1,63}$/, 'Enter a UPI ID, such as name@bank.')

export const withdrawalAccountSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('bank'),
    holder: text(80).min(2, 'Enter the name on the account.'),
    number: accountNumber,
    ifsc,
  }),
  z.object({ kind: z.literal('upi'), upiId }),
])
export type WithdrawalAccount = z.infer<typeof withdrawalAccountSchema>
export const withdrawalAccountKinds = ['bank', 'upi'] as const
export type WithdrawalAccountKind = (typeof withdrawalAccountKinds)[number]

/** The same details on their way out. They were checked when they came in. */
const shownAccountSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('bank'), holder: z.string(), number: z.string(), ifsc: z.string() }),
  z.object({ kind: z.literal('upi'), upiId: z.string() }),
])

/* ---------- The owner ---------- */

export const withdrawalInputSchema = z.object({
  amountPaise: money.min(1, 'Enter an amount above zero.').max(2_000_000_000, 'This amount is too high.'),
  account: withdrawalAccountSchema,
  note: text(300).default(''),
})
export type WithdrawalInput = z.infer<typeof withdrawalInputSchema>

/** The ledger row that paid a request. */
const paidSchema = z.object({
  method: z.enum(payoutMethods),
  reference: z.string(),
  paidAt: z.iso.datetime(),
  /** The payment was recorded by mistake and taken back in the ledger. The money is due again. */
  isReversed: z.boolean(),
})

const requestFields = {
  id: z.uuid(),
  amountPaise: money,
  status: z.enum(withdrawalStatuses),
  account: shownAccountSchema,
  note: z.string(),
  rejectionReason: z.string(),
  createdAt: z.iso.datetime(),
  /** When an admin approved or rejected it. */
  decidedAt: z.iso.datetime().nullable(),
  /** Only when it is paid. */
  paid: paidSchema.nullable(),
}

/** A request as its owner sees it. */
export const withdrawalSchema = z.object(requestFields)
export type WithdrawalDto = z.infer<typeof withdrawalSchema>

/** Everything the owner's "Withdraw" page shows. */
export const withdrawalOverviewSchema = z.object({
  /** Counted from the very first order: earned on delivered orders, less what was paid. */
  earnedPaise: money,
  paidPaise: money,
  duePaise: money,
  /** Held by requests that still wait. */
  openPaise: money,
  /** The most a new request can ask for. 0 while another request waits. */
  availablePaise: money,
  /** The newest first. At most 200. */
  requests: z.array(withdrawalSchema),
})
export type WithdrawalOverview = z.infer<typeof withdrawalOverviewSchema>

/* ---------- Admin ---------- */

export const listWithdrawalsSchema = z.object({
  status: z.enum(withdrawalStatuses).optional(),
  restaurantId: z.uuid().optional(),
})
export type ListWithdrawals = z.infer<typeof listWithdrawalsSchema>

export const rejectWithdrawalSchema = z.object({ reason: text(300).min(3, 'Say why, so the restaurant knows.') })

/** How the admin paid. The amount and the restaurant come from the request. */
export const payWithdrawalSchema = z.object({
  method: z.enum(payoutMethods),
  /** The bank or UPI number of the payment. */
  reference: text(80).default(''),
  note: text(200).default(''),
})
export type PayWithdrawal = z.infer<typeof payWithdrawalSchema>

/** A request as the admin sees it. */
export const adminWithdrawalSchema = z.object({
  ...requestFields,
  restaurantId: z.uuid(),
  /** Empty when the restaurant is gone. */
  restaurantName: z.string(),
  restaurantPhone: z.string(),
  /** What is due to the restaurant right now, whatever this request asks for. */
  duePaise: money,
  /** The staff member who approved or rejected it. Empty before that, or when that account is gone. */
  decidedByName: z.string(),
  /** The ledger row that paid it. */
  payoutId: z.uuid().nullable(),
})
export type AdminWithdrawalDto = z.infer<typeof adminWithdrawalSchema>

/* ---------- The owner's month of sales and tax ---------- */

/** A month in Indian time, as "2026-12". */
export const taxSummaryQuerySchema = z.object({
  month: z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/, 'Choose a month.'),
})
export type TaxSummaryQuery = z.infer<typeof taxSummaryQuerySchema>

const taxMoney = {
  /** The dishes as on the bill, without tax, before any discount. */
  foodPaise: money,
  /** The GST on the bill, on food and packaging together. The bill does not keep them apart. */
  gstPaise: money,
  /** The packaging charge, without tax. */
  packagingPaise: money,
  /** What the platform kept of the food. */
  commissionPaise: money,
  /** What the restaurant gets. */
  restaurantPaise: money,
}

/** The most orders one answer lists. The sums always count every order of the month. */
export const TAX_SUMMARY_ORDERS = 500

/** Delivered orders only, each counted on the day it was delivered. */
export const taxSummarySchema = z.object({
  month: z.string(),
  from: day,
  to: day,
  totals: z.object({ orders: z.number().int(), ...taxMoney }),
  /** Only days with a delivered order, the newest first. */
  days: z.array(z.object({ day, orders: z.number().int(), ...taxMoney })),
  /** The newest first. At most `TAX_SUMMARY_ORDERS`. */
  orders: z.array(z.object({ id: z.uuid(), number: z.string(), deliveredAt: z.iso.datetime(), ...taxMoney })),
})
export type TaxSummary = z.infer<typeof taxSummarySchema>
