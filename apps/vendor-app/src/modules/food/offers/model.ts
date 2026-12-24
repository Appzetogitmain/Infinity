import type { CouponDto, OfferDto } from '@shared/contracts/food'
import type { PartnerCouponInput } from '@shared/contracts/food/partner-offers'
import { rupees, toPaise } from '../model'

/** The words and sums of the offers pages. Nothing here talks to the server or reads the clock by itself. */

const DAY = 86_400_000
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "24 Dec 2026", by the phone's clock. */
export function dayOf(iso: string) {
  const at = new Date(iso)
  return `${at.getDate()} ${months[at.getMonth()] ?? ''} ${at.getFullYear()}`
}

/** 1550 → "15.5%" */
export const percentOf = (bps: number) => `${bps / 100}%`

type Terms = Pick<OfferDto, 'discountType' | 'percentBps' | 'flatPaise' | 'maxDiscountPaise' | 'minOrderPaise'>

/** "20% off up to ₹150 on orders of ₹299 or more", as the customer reads it. */
export function discountLine(offer: Terms) {
  const isPercent = offer.discountType === 'percent'
  const off = isPercent ? `${percentOf(offer.percentBps)} off` : `${rupees(offer.flatPaise)} off`
  const cap = isPercent && offer.maxDiscountPaise ? ` up to ${rupees(offer.maxDiscountPaise)}` : ''
  const from = offer.minOrderPaise ? ` on orders of ${rupees(offer.minOrderPaise)} or more` : ' on any order'
  return off + cap + from
}

/* ---------- A coupon in the owner's list ---------- */

export type CouponState = 'active' | 'paused' | 'later' | 'expired' | 'used_up'
export const couponStates: Record<CouponState, readonly [string, 'success' | 'warning' | 'info' | 'neutral']> = {
  active: ['Active', 'success'],
  expired: ['Expired', 'neutral'],
  later: ['Starts later', 'info'],
  paused: ['Paused', 'warning'],
  used_up: ['Used up', 'neutral'],
}

/** What a customer would find now. The order is the one the server refuses in. */
export function stateOf(coupon: Pick<CouponDto, 'isActive' | 'startsAt' | 'endsAt' | 'usageLimit' | 'usedCount'>, now: number): CouponState {
  if (coupon.endsAt && Date.parse(coupon.endsAt) <= now) return 'expired'
  if (!coupon.isActive) return 'paused'
  if (coupon.startsAt && Date.parse(coupon.startsAt) > now) return 'later'
  if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) return 'used_up'
  return 'active'
}

/** "Used 3 of 100", or "Used 3 times" when there is no limit. */
export const usageLine = ({ usedCount, usageLimit }: Pick<CouponDto, 'usedCount' | 'usageLimit'>) =>
  usageLimit === null ? `Used ${usedCount} ${usedCount === 1 ? 'time' : 'times'}` : `Used ${usedCount} of ${usageLimit}`

/** "From 1 Jan 2027 · Ends 24 Jan 2027" */
export function validityLine({ startsAt, endsAt }: Pick<CouponDto, 'startsAt' | 'endsAt'>, now: number) {
  const start = startsAt && Date.parse(startsAt) > now ? `From ${dayOf(startsAt)} · ` : ''
  if (!endsAt) return `${start}No end date`
  return `${start}${Date.parse(endsAt) <= now ? 'Ended' : 'Ends'} ${dayOf(endsAt)}`
}

/* ---------- The form of a coupon ---------- */

export const discountTypes = [['percent', 'Percentage off'], ['flat', 'Flat amount off']] as const
export const audiences = [['all', 'All customers'], ['first', 'First order only']] as const
const lengths = [['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['none', 'No end date']] as const
/** `keep` leaves the end of a coupon that is being changed where it is. */
export type Ends = (typeof lengths)[number][0] | 'keep'

/** How long the coupon runs from today. A coupon that already has an end can also keep it. */
export const endChoices = (coupon?: CouponDto): readonly (readonly [Ends, string])[] =>
  coupon?.endsAt ? [['keep', `Keep ${dayOf(coupon.endsAt)}`], ...lengths] : lengths

export type CouponForm = {
  code: string
  type: CouponDto['discountType']
  /** A percentage or rupees, as `type` says. */
  value: string
  minOrder: string
  maxDiscount: string
  audience: (typeof audiences)[number][0]
  usageLimit: string
  perUser: string
  ends: Ends
}
export type CouponField = keyof CouponForm | 'form'
export type CouponErrors = Partial<Record<CouponField, string | undefined>>

const amount = (paise: number) => (paise ? String(paise / 100) : '')
const count = (value: number | null) => (value === null ? '' : String(value))

/** The form of a new coupon, or of one that is being changed. */
export const formOf = (coupon?: CouponDto): CouponForm => ({
  audience: coupon?.isFirstOrderOnly ? 'first' : 'all',
  code: coupon?.code ?? '',
  ends: coupon ? (coupon.endsAt ? 'keep' : 'none') : '30',
  maxDiscount: amount(coupon?.maxDiscountPaise ?? 0),
  minOrder: amount(coupon?.minOrderPaise ?? 0),
  perUser: count(coupon?.perUserLimit ?? null),
  type: coupon?.discountType ?? 'percent',
  usageLimit: count(coupon?.usageLimit ?? null),
  value: coupon ? (coupon.discountType === 'percent' ? String(coupon.percentBps / 100) : amount(coupon.flatPaise)) : '',
})

/** Only capital letters and digits can be a code. */
export const maskCode = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20)

/** "12.5" → 1250. Undefined when it is not a percentage above 0 and up to 100. */
function toBps(text: string) {
  const bps = /^\d{1,3}(\.\d{1,2})?$/.test(text.trim()) ? Math.round(Number(text) * 100) : 0
  return bps > 0 && bps <= 10_000 ? bps : undefined
}
/** An empty field is 0, which means "none". Undefined when it is not an amount. */
const optionalPaise = (text: string) => (text.trim() ? toPaise(text) : 0)
/** An empty field is null, which means "no limit". Undefined when it is not a whole number above zero. */
function optionalCount(text: string) {
  if (!text.trim()) return null
  return /^[1-9]\d{0,5}$/.test(text.trim()) ? Number(text) : undefined
}

/**
 * What the form says, ready to send, or what is wrong with it. The server checks the same again.
 * When a coupon starts and whether it is on are not in the form: a changed coupon keeps them.
 */
export function readForm(form: CouponForm, coupon: CouponDto | undefined, now: number): { body: PartnerCouponInput } | { errors: CouponErrors } {
  const errors: CouponErrors = {}
  const isPercent = form.type === 'percent'
  const percentBps = isPercent ? toBps(form.value) : 0
  const flatPaise = isPercent ? 0 : toPaise(form.value) || undefined
  if (percentBps === undefined) errors.value = 'Enter a percentage from 1 to 100.'
  if (flatPaise === undefined) errors.value = 'Enter the amount in rupees.'

  const minOrderPaise = optionalPaise(form.minOrder)
  if (minOrderPaise === undefined) errors.minOrder = 'Enter an amount in rupees, or leave it empty.'
  const maxDiscountPaise = isPercent ? optionalPaise(form.maxDiscount) : 0
  if (maxDiscountPaise === undefined) errors.maxDiscount = 'Enter an amount in rupees, or leave it empty.'
  const usageLimit = optionalCount(form.usageLimit)
  if (usageLimit === undefined) errors.usageLimit = 'Enter a whole number above zero, or leave it empty.'
  const perUserLimit = optionalCount(form.perUser)
  if (perUserLimit === undefined) errors.perUser = 'Enter a whole number above zero, or leave it empty.'
  if (!/^[A-Z0-9]{3,20}$/.test(form.code)) errors.code = 'Use 3 to 20 letters and numbers.'

  if (
    percentBps === undefined || flatPaise === undefined || minOrderPaise === undefined || maxDiscountPaise === undefined ||
    usageLimit === undefined || perUserLimit === undefined || errors.code
  ) {
    return { errors }
  }
  const endsAt =
    form.ends === 'keep' ? (coupon?.endsAt ?? null) : form.ends === 'none' ? null : new Date(now + Number(form.ends) * DAY).toISOString()
  return {
    body: {
      code: form.code,
      discountType: form.type,
      endsAt,
      flatPaise,
      isActive: coupon?.isActive ?? true,
      isFirstOrderOnly: form.audience === 'first',
      maxDiscountPaise,
      minOrderPaise,
      percentBps,
      perUserLimit,
      startsAt: coupon?.startsAt ?? null,
      usageLimit,
    },
  }
}

const fieldOfName: Record<string, CouponField> = {
  code: 'code',
  discountType: 'value',
  endsAt: 'ends',
  flatPaise: 'value',
  maxDiscountPaise: 'maxDiscount',
  minOrderPaise: 'minOrder',
  percentBps: 'value',
  perUserLimit: 'perUser',
  usageLimit: 'usageLimit',
}

/** Puts what the contract or the server says about its fields under the fields of the form. */
export function toFormErrors(fieldErrors: Record<string, string>) {
  const errors: CouponErrors = {}
  for (const [name, message] of Object.entries(fieldErrors)) errors[fieldOfName[name] ?? 'form'] ??= message
  return errors
}

/* ---------- An outlet ---------- */

export const approvals = {
  approved: ['Approved', 'success'],
  pending: ['Waiting for approval', 'warning'],
  rejected: ['Not accepted', 'danger'],
} as const

/** "Vijay Nagar, Indore" */
export const placeOf = ({ area, city }: { area: string; city: string }) => [area, city].filter(Boolean).join(', ')

/** "4.3 (120 reviews)" */
export const ratingLine = ({ rating, ratingCount }: { rating: number; ratingCount: number }) =>
  ratingCount ? `${rating.toFixed(1)} (${ratingCount} ${ratingCount === 1 ? 'review' : 'reviews'})` : 'No reviews yet'
