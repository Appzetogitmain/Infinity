import type { MethodField, PayTo, StoreBalance, WithdrawalStatus } from '@contracts/grocery/withdrawals'

/** The rules of paying sellers. Nothing here reads the database, so it is tested without one. */

/** The statuses a request can be in just before it becomes `to`. */
export const statusesBefore: Record<Exclude<WithdrawalStatus, 'requested'>, WithdrawalStatus[]> = {
  cancelled: ['requested'],
  approved: ['requested'],
  /** An approved one can still be rejected, such as when less is due by then. */
  rejected: ['requested', 'approved'],
  paid: ['approved'],
}
/** A request that still waits for an answer or for the money. */
export const openStatuses: WithdrawalStatus[] = ['requested', 'approved']

/**
 * What the platform owes a store. When the store delivers an order itself it takes the cash at the door, so that
 * cash is money it already has. The cash of an order a delivery partner took is not the store's, and neither is
 * an online payment: its share of those is due.
 */
export function storeBalance(earnedPaise: number, cashPaise: number, paidPaise: number): StoreBalance {
  return { earnedPaise, cashPaise, paidPaise, duePaise: Math.max(earnedPaise - cashPaise - paidPaise, 0) }
}

const rupees = (paise: number) => `Rs ${(paise / 100).toFixed(2)}`

/** Why this amount cannot be asked for. Empty when it can. */
export function amountProblem(amountPaise: number, duePaise: number, minPaise: number) {
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) return 'Enter an amount above zero.'
  if (duePaise <= 0) return 'Nothing is due to you right now.'
  if (amountPaise > duePaise) return `You can ask for at most ${rupees(duePaise)}.`
  if (amountPaise < minPaise) return `The smallest payout is ${rupees(minPaise)}.`
  return ''
}

/** Why an admin cannot write down this payment to a store. Empty when they can. */
export function paymentProblem(amountPaise: number, duePaise: number) {
  if (duePaise <= 0) return 'Nothing is due to this seller.'
  return amountPaise > duePaise ? `Only ${rupees(duePaise)} is due to this seller.` : ''
}

const checks: Record<MethodField['type'], { clean: (value: string) => string; rule: RegExp; problem: string }> = {
  text: { clean: (value) => value, rule: /^/, problem: '' },
  digits: { clean: (value) => value.replace(/[\s-]/g, ''), rule: /^\d+$/, problem: 'Use digits only.' },
  email: { clean: (value) => value, rule: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, problem: 'Enter an email address.' },
  phone: { clean: (value) => value.replace(/[\s-]/g, ''), rule: /^[6-9]\d{9}$/, problem: 'Enter a 10-digit phone number.' },
}

/**
 * Checks what a seller filled in against the fields of the method. Values for other fields are dropped.
 * `problems` is keyed by the field's name.
 */
export function readDetails(fields: MethodField[], values: Record<string, string>) {
  const details: PayTo['details'] = []
  const problems: Record<string, string> = {}
  for (const { name, type, isRequired } of fields) {
    const { clean, rule, problem } = checks[type]
    const value = clean((Object.hasOwn(values, name) ? values[name]! : '').trim())
    if (!value) {
      if (isRequired) problems[name] = 'Fill this in.'
    } else if (!rule.test(value)) problems[name] = problem
    else details.push({ name, value })
  }
  return { details, problems }
}
