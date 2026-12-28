import type { Alert, Going, PartnerItem } from '@contracts/pet-care/features'
import type { SittingState } from '@contracts/pet-care/sitting'
import { db } from '@/config/database'
import type { Prisma } from '@/generated/prisma/client'
import { momentOf, plusMinutes, today } from './days'
import { getSettings } from './settings.service'
import { offersFor } from './sitting.replace'
import { sittingDue, sittingEarned } from './sitting.rules'
import { isGoingOn, isOver, sittingStatus } from './sitting.view'

/** What sittings tell the first pages of the two apps and of the admin panel, and the earnings. */

const DAY = 24 * 60
const show = (at: Date) => at.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })
const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN')}`
const parts = {
  order: true, provider: true, pets: { include: { pet: true } }, visits: { orderBy: { startsAt: 'asc' } }, claims: true, replacements: { orderBy: { createdAt: 'desc' } },
} satisfies Prisma.PetSittingInclude
type Row = Prisma.PetSittingGetPayload<{ include: typeof parts }>
const namesOf = ({ pets }: Row) => pets.map(({ pet }) => pet.name).join(' and ')
/** The visit that is going on or comes next, else the first one. */
const nextOf = ({ visits }: Row) => visits.find(({ state, endsAt }) => state === 'going_on' || (state === 'planned' && endsAt > new Date())) ?? visits[0]!

const ownerWords: Record<SittingState, [string, Going['tone']]> = {
  requested: ['Waiting for an answer', 'live'], accepted: ['Accepted, please pay', 'live'], confirmed: ['Confirmed', 'live'], checked_in: ['Sitter is there', 'live'], in_care: ['In care', 'live'],
  emergency: ['Emergency', 'off'], ready_for_pickup: ['Please check', 'live'], completed: ['Finished', 'done'], declined: ['Not possible', 'off'], cancelled: ['Cancelled', 'off'],
}
function askOf(row: Row) {
  const status = sittingStatus(row)
  const duePaise = sittingDue(row, status)
  if (status === 'emergency') return 'Emergency: call the sitter'
  if (duePaise) return `${rupees(duePaise)} to pay`
  if (isGoingOn(status) && row.replacements[0]?.status === 'agreed') return 'Is another sitter all right for you?'
  if (isGoingOn(status) && row.stoppedAt) return 'Your sitter cannot come'
  if (row.visits.some(({ state, arrivalAskedAt, arrivalConfirmedAt, endsAt }) => state === 'planned' && arrivalAskedAt && !arrivalConfirmedAt && endsAt > new Date())) return 'Is your sitter at the door?'
  if (row.claims.some((claim) => claim.status === 'open' && claim.by === 'partner')) return 'Your answer is needed about a claim'
  if (row.isKeyOut && isOver(status)) return 'Is your key back?'
  return status === 'ready_for_pickup' ? 'Is everything fine at home?' : ''
}

export async function going(customerId: string): Promise<Going[]> {
  const rows = await db.petSitting.findMany({ where: { order: { customerId } }, include: parts, orderBy: { createdAt: 'desc' }, take: 100 })
  return rows.map((row) => {
    const status = sittingStatus(row)
    const [label, tone] = ownerWords[status]
    const ask = askOf(row)
    const { startsAt } = nextOf(row)
    return { feature: 'sitting', id: row.orderId, title: `Sitting for ${namesOf(row)}`, line: `${row.provider.name} · ${show(startsAt)}`, label, tone, isCurrent: !isOver(status) || ask !== '', ask, at: startsAt.toISOString() }
  })
}

const sitterWords: Record<SittingState, [string, PartnerItem['tone']]> = {
  requested: ['New', 'warning'], accepted: ['Waits for the payment', 'info'], confirmed: ['Confirmed', 'info'], checked_in: ['You are there', 'info'], in_care: ['In care', 'info'],
  emergency: ['Emergency', 'danger'], ready_for_pickup: ['Owner checks', 'info'], completed: ['Finished', 'success'], declined: ['Declined', 'danger'], cancelled: ['Cancelled', 'danger'],
}
export async function work(providerId: string): Promise<PartnerItem[]> {
  const day = today()
  const begin = momentOf(day, '00:00')
  const [rows, offers] = await Promise.all([
    db.petSitting.findMany({ where: { providerId, OR: [{ endedAt: null }, { endedAt: { gte: begin } }, { order: { status: 'ready_for_pickup' } }] }, include: parts, orderBy: { startsAt: 'asc' }, take: 100 }),
    offersFor(providerId),
  ])
  return [
    ...offers.map(({ id, status, visits, area }): PartnerItem => ({
      feature: 'sitting', id, title: 'Take over a sitting', line: `${area} · ${visits.length === 1 ? '1 visit' : `${visits.length} visits`}`, label: status === 'asked' ? 'New' : 'Waits for the owner',
      tone: status === 'asked' ? 'warning' : 'info', needsAnswer: status === 'asked', isToday: false, at: visits[0]!.from,
    })),
    ...rows.map((row): PartnerItem => {
      const status = sittingStatus(row)
      const [label, tone] = sitterWords[status]
      const { startsAt } = nextOf(row)
      return {
        feature: 'sitting', id: row.orderId, title: `Sitting for ${namesOf(row)}`, line: `${row.customerName || 'Customer'} · ${show(startsAt)}`, label, tone, needsAnswer: status === 'requested',
        isToday: (isGoingOn(status) && row.visits.some((visit) => ['planned', 'going_on', 'done'].includes(visit.state) && today(visit.startsAt) <= day && today(visit.endsAt) >= day)) || status === 'emergency',
        at: startsAt.toISOString(),
      }
    }),
  ]
}

const hasHappened = { paidOnlinePaise: { gt: 0 } }
export async function alerts(): Promise<Alert[]> {
  const now = new Date()
  const { lateMinutes } = (await getSettings()).sitting
  const lastDay = plusMinutes(now, -DAY)
  const [late, closed, claims, stopped, keys] = await Promise.all([
    // Also a visit that was begun and never finished: without its report nothing goes on.
    db.petSittingVisit.count({
      where: {
        sitting: hasHappened,
        OR: [{ state: { in: ['planned', 'missed'] }, noEntryAt: null, startsAt: { gte: lastDay, lte: plusMinutes(now, -lateMinutes) } }, { state: 'going_on', endsAt: { lte: lastDay } }],
      },
    }),
    db.petSittingVisit.count({ where: { sitting: hasHappened, state: { in: ['planned', 'missed'] }, noEntryAt: { gte: lastDay } } }),
    db.petSittingClaim.count({ where: { OR: [{ kind: 'damage', status: { in: ['open', 'agreed', 'refused'] } }, { kind: 'vet', status: 'open' }] } }),
    db.petSitting.count({ where: { stoppedAt: { not: null }, endedAt: null } }),
    db.petSitting.count({ where: { isKeyOut: true, endedAt: { lte: plusMinutes(now, -2 * DAY) } } }),
  ])
  const alert = (title: string, helper: string, value: number): Alert => ({ feature: 'sitting', title, helper, value, page: 'sitting', isUrgent: value > 0 })
  return [
    alert('Late sitting visits', 'Nobody checked in, or no report came', late), alert('Sitters at a closed door', 'Call the owner and the backup contact', closed),
    alert('Sitting claims', 'Something broke, or a vet bill', claims), alert('Sitters who cannot go on', 'Help to find another one', stopped), alert('Keys not back', 'Two days after the last visit', keys),
  ]
}

/** All that ended for good, one row for each sitter who was there. */
export async function earned(client: Prisma.TransactionClient, providerId?: string) {
  const rows = await client.petSitting.findMany({
    where: { ...hasHappened, order: { status: { in: ['completed', 'cancelled'] } }, ...(providerId ? { sitterIds: { has: providerId } } : {}) }, include: { visits: true, claims: true },
  })
  return rows.flatMap((row) => sittingEarned(row, providerId))
}

export async function about(orderId: string) {
  const row = await db.petSitting.findUnique({ where: { orderId }, include: { order: true, visits: { orderBy: { startsAt: 'asc' } } } })
  // A report of the owner is about the one who was there last, also after another sitter took over.
  const last = row?.visits.filter(({ checkedInAt }) => checkedInAt).at(-1)
  return row && { metProviderId: last?.providerId ?? null, providerId: row.providerId, customerId: row.order.customerId, customerName: row.customerName, status: row.order.status }
}
