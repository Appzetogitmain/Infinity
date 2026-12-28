import { noRules, planRulesSchema, type PlanRules } from '@contracts/fitness'
import { serviceOf } from '@contracts/fitness/services'
import type { Prisma } from '@/generated/prisma/client'

/** What the venue took itself: cash, or its own UPI. It is written down beside the order and never paid out by us. */
export type Offline = { method: 'cash' | 'upi'; note: string; takenBy: string }

export const saveOffline = (tx: Prisma.TransactionClient, offline: Offline, sale: { orderId: string; venueId: string; what: string; customerName: string; amountPaise: number }) =>
  tx.fitnessOfflineSale.create({ data: { ...offline, ...sale } })

/** The saved rules of a plan or a membership. One without any has the usual ones. */
export const rulesOf = (row: { rules?: { rules: Prisma.JsonValue } | null }): PlanRules => planRulesSchema.safeParse(row.rules?.rules ?? {}).data ?? noRules

/** Whether a membership pays for this kind of class. A gym time belongs to every membership. */
export function coversKind(row: { includesClasses: boolean; rules?: { rules: Prisma.JsonValue } | null }, kind: string) {
  if (kind === 'gym_slot') return true
  const { services } = rulesOf(row)
  return row.includesClasses && (!services.length || services.includes(serviceOf(kind) ?? ''))
}
