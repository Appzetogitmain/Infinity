import type { SittingKind, SittingState } from '@contracts/pet-care/sitting'
import { addDays, momentOf, plusMinutes, today } from './days'
import type { Sold } from './money'
import { nextStayStates, type Actor } from './pet-care.flow'
import { daysBetween } from './stays.rules'

/** The rules of a sitting that need no database. */

/** From this long before a visit the sitter can check in. */
export const EARLY_MINUTES = 60
/** The phone of the sitter has to be this near to the address. */
export const NEAR_METERS = 200

/** The moves of a stay. Here the owner can also end the rest of the visits, and care that nobody closes ends by itself. */
export const nextSittingStates = (actor: Actor, from: SittingState): SittingState[] => [
  ...nextStayStates(actor, from), ...(from === 'in_care' && (actor === 'customer' || actor === 'system') ? (['ready_for_pickup'] as const) : []),
]

export type Times = { startsAt: Date; endsAt: Date }
type Offered = { kind: string; minutes: number | null; from: string; to: string }
/** Every time the sitter comes, the first one first. */
export function visitTimes({ kind, minutes, from, to }: Offered, days: readonly string[], times: readonly string[]): Times[] {
  const each = (day: string): Times[] =>
    (kind as SittingKind) === 'visit'
      ? times.map((time) => ({ startsAt: momentOf(day, time), endsAt: plusMinutes(momentOf(day, time), minutes ?? 0) }))
      : [{ startsAt: momentOf(day, from), endsAt: momentOf(kind === 'overnight' ? addDays(day, 1) : day, to) }]
  return days.flatMap(each).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
}
export const meet = (a: Times, b: Times) => a.startsAt < b.endsAt && b.startsAt < a.endsAt
export const meetsItself = (times: readonly Times[]) => times.some((one, i) => i > 0 && meet(times[i - 1]!, one))

export const visitPrice = ({ pricePaise, extraPetPaise }: { pricePaise: number; extraPetPaise: number }, pets: number) => pricePaise + extraPetPaise * (pets - 1)

/** What a sitter keeps after commission. */
export const netTotal = (paise: number, commissionBps: number) => paise - Math.round((paise * commissionBps) / 10_000)

type Visit = Times & { providerId: string; state: string; noEntryAt: Date | null; commissionBps: number }
/** Nobody checked in long after the start, and the sitter did not stand at a closed door. */
export const isLate = ({ state, startsAt, noEntryAt }: Pick<Visit, 'state' | 'startsAt' | 'noEntryAt'>, lateMinutes: number, now = new Date()) =>
  state === 'planned' && noEntryAt === null && plusMinutes(startsAt, lateMinutes) <= now
export const comingVisits = <V extends Pick<Visit, 'state' | 'endsAt'>>(visits: readonly V[], now = new Date()) => visits.filter(({ state, endsAt }) => state === 'planned' && endsAt > now)

type Leaving = { visits: readonly Visit[]; isStopped: boolean; freeDays: number; lateMinutes: number; now?: Date }
/** How many visits the owner loses by cancelling now: one, only when it is late, and never when the sitter stopped, did not come or is late. */
export function lostVisits({ visits, isStopped, freeDays, lateMinutes, now = new Date() }: Leaving) {
  const next = comingVisits(visits, now)[0]
  if (!next || isStopped) return 0
  const letDown = visits.some((visit) => !visit.noEntryAt && (visit.state === 'missed' || (visit.state === 'planned' && visit.endsAt <= now) || isLate(visit, lateMinutes, now)))
  return !letDown && daysBetween(today(now), today(next.startsAt)) < freeDays ? 1 : 0
}

type Claim = { providerId: string; kind: string; status: string; amountPaise: number; settledPaise: number }
export type Money = { visitPaise: number; visitCount: number; paidOnlinePaise: number; refundPaise: number; visits: readonly Visit[]; claims: readonly Claim[] }

/** The first payment is always for all visits. Vet bills come after it. */
export const paidForVisits = ({ paidOnlinePaise, visitPaise, visitCount }: Pick<Money, 'paidOnlinePaise' | 'visitPaise' | 'visitCount'>) => (paidOnlinePaise ? visitPaise * visitCount : 0)
export const vetBills = (claims: readonly Claim[], ...statuses: string[]) =>
  claims.reduce((sum, { kind, status, amountPaise }) => sum + (kind === 'vet' && statuses.includes(status) ? amountPaise : 0), 0)
export const settledFor = (claims: readonly Claim[]) => claims.reduce((sum, { settledPaise }) => sum + settledPaise, 0)

/** The visits this sitter is paid for, less what was given back for claims. */
export const partOf = ({ visits, claims, visitPaise }: Pick<Money, 'visits' | 'claims' | 'visitPaise'>, providerId: string) =>
  visits.filter((visit) => visit.providerId === providerId && ['done', 'kept'].includes(visit.state)).length * visitPaise - settledFor(claims.filter((claim) => claim.providerId === providerId))

const inCare: readonly SittingState[] = ['checked_in', 'in_care', 'emergency', 'ready_for_pickup', 'completed']
/** What is to pay now: first all visits, later the vet bills the owner agreed to. */
export const sittingDue = (row: Money, status: SittingState) =>
  status === 'accepted' && !row.paidOnlinePaise ? row.visitPaise * row.visitCount : inCare.includes(status) ? vetBills(row.claims, 'agreed') : 0

/**
 * What each sitter earned in a sitting that has ended. All rows together are what was paid less what was given back.
 * What a sitter laid out for the vet comes back without commission.
 */
export function sittingEarned(row: Money & { sitterIds: readonly string[] }, only?: string): (Sold & { providerId: string })[] {
  return row.sitterIds
    .filter((id) => !only || id === only)
    .map((providerId) => {
      const visits = row.visits.filter((visit) => visit.providerId === providerId && ['done', 'kept'].includes(visit.state))
      const claims = row.claims.filter((claim) => claim.providerId === providerId)
      const laidOutPaise = vetBills(claims, 'paid')
      return {
        providerId, paidOnlinePaise: visits.length * row.visitPaise + laidOutPaise, paidCashPaise: 0, refundPaise: settledFor(claims), laidOutPaise,
        commissionBps: visits.at(-1)?.commissionBps ?? 0,
      }
    })
    .filter(({ paidOnlinePaise }) => paidOnlinePaise > 0)
}
