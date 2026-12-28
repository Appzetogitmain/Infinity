import type { Address } from '@contracts/addresses'
import type { PetCareSettings } from '@contracts/pet-care/admin'
import type { Replacement, SittingClaim, SittingDto, SittingServiceDto, SittingState, SittingVisit, VisitTask } from '@contracts/pet-care/sitting'
import { db } from '@/config/database'
import { metersBetween } from '@/core/location/geo'
import type { PetProvider, PetSittingService, PetSittingVisit, Prisma } from '@/generated/prisma/client'
import { petCard } from './bookings.view'
import { ratingOf } from './discover.service'
import { paymentStatusOf } from './money'
import { inCare, nextStayStates } from './pet-care.flow'
import { plusMinutes } from './days'
import { readSealed } from './pets.service'
import { getSettings } from './settings.service'
import { comingVisits, isLate, lostVisits, netTotal, paidForVisits, settledFor, sittingDue, vetBills } from './sitting.rules'

export const sittingParts = {
  order: true, provider: true, pets: { include: { pet: true } }, visits: { orderBy: { startsAt: 'asc' } }, keys: { orderBy: { createdAt: 'asc' } },
  claims: { orderBy: { createdAt: 'asc' } }, replacements: { orderBy: { createdAt: 'desc' } }, looks: { orderBy: { createdAt: 'desc' } },
} satisfies Prisma.PetSittingInclude
export type SittingRow = Prisma.PetSittingGetPayload<{ include: typeof sittingParts }>

export const sittingStatus = ({ order }: { order: { status: string } }) => order.status as SittingState
/** Paid, and not over for good. The sitter needs the address, the backup contact and the vet. */
/** Damage can be found after the sitter has gone. */
const CLAIM_DAYS = 7
export const isJustOver = (row: Pick<SittingRow, 'order' | 'endedAt'>) =>
  sittingStatus(row) === 'completed' && row.endedAt !== null && plusMinutes(row.endedAt, CLAIM_DAYS * 24 * 60) > new Date()
export const isGoingOn = (status: SittingState) => status === 'confirmed' || inCare.includes(status)
export const isOver = (status: SittingState) => ['completed', 'declined', 'cancelled'].includes(status)

export const serviceDto = ({ id, kind, name, about, species, maxPets, minutes, from, to, pricePaise, extraPetPaise, isActive }: PetSittingService) =>
  ({ id, kind, name, about, species, maxPets, minutes, from, to, pricePaise, extraPetPaise, isActive }) as SittingServiceDto
export const roundKm = (meters: number) => Math.round(meters / 100) / 10
export const sitterCard = (row: PetProvider, meters: number) => ({
  id: row.id, name: row.name, about: row.about, image: row.image, area: row.area, city: row.city, rating: ratingOf(row), ratingCount: row.ratingCount, distanceKm: roundKm(meters),
})
/** All that a sitter knows of the place before it is confirmed. */
export const areaOf = (address: unknown) => {
  const { city, pincode } = address as Address
  return `${city} ${pincode}`
}
export const ticksOf = ({ tasks }: Pick<PetSittingVisit, 'tasks'>) => (tasks ?? []) as unknown as Omit<VisitTask, 'name'>[]
/** The sitter enters the code of the owner at their first visit. */
export const needsCode = ({ visits, providerId }: Pick<SittingRow, 'visits' | 'providerId'>) => !visits.some((visit) => visit.providerId === providerId && visit.checkedInAt)

/** Who reads it. A sitter who was replaced sees only what is left of their own part. */
export type Reader = 'customer' | 'admin' | { providerId: string }

type With = { settings: PetCareSettings; review: SittingDto['review']; sitters: Map<string, PetProvider> }

function sittingDto(row: SittingRow, reader: Reader, { settings: { sitting: settings }, review, sitters }: With): SittingDto {
  const status = sittingStatus(row)
  const now = new Date()
  const { provider } = row
  const own = typeof reader === 'string' ? null : reader.providerId
  const isMine = own === null || own === row.providerId
  const isOwner = reader === 'customer'
  const knowsPlace = own === null || (isMine && isGoingOn(status))
  const knowsWords = own === null || (isMine && !isOver(status))
  const hasOwnKey = row.keys.some((key) => key.providerId === own && !key.returnConfirmedAt)
  const knowsPhone = knowsPlace || hasOwnKey || (isMine && status === 'accepted')
  const mine = <T extends { providerId: string }>(list: readonly T[]) => (own === null ? [...list] : list.filter(({ providerId }) => providerId === own))
  const person = (id: string) => ({ id, name: sitters.get(id)?.name ?? '' })
  const totalPaise = row.visitPaise * row.visitCount + vetBills(row.claims, 'agreed', 'paid')
  const duePaise = sittingDue(row, status)
  const refundPaise = row.refundPaise + settledFor(row.claims)
  const canCancel = nextStayStates('customer', status).includes('cancelled')
  const canEnd = status === 'in_care' && !row.visits.some(({ state }) => state === 'going_on') && comingVisits(row.visits, now).length > 0
  const lost = lostVisits({ visits: row.visits, isStopped: row.stoppedAt !== null, freeDays: settings.freeCancelDays, lateMinutes: settings.lateMinutes, now })
  const done = row.visits.filter(({ state }) => state === 'done').length
  const asked = row.replacements[0]
  const other = asked && ['asked', 'agreed', 'declined', 'refused'].includes(asked.status) && isGoingOn(status) && isMine ? sitters.get(asked.providerId) : undefined
  const paidVisits = own === null ? [] : mine(row.visits).filter(({ state }) => ['planned', 'going_on', 'done', 'kept'].includes(state))
  return {
    id: row.orderId, status, kind: row.kind as SittingDto['kind'],
    service: { id: row.serviceId, name: row.serviceName, minutes: row.minutes },
    pets: row.pets.map(({ pet }) => ({ ...petCard(pet), temperament: pet.temperament as SittingDto['pets'][number]['temperament'], behaviourNote: pet.behaviourNote })),
    sitter: {
      id: provider.id, name: provider.name, phone: isOwner && !row.payBy ? '' : provider.phone, image: provider.image, area: provider.area, city: provider.city,
      rating: ratingOf(provider), ratingCount: provider.ratingCount,
    },
    customer: { name: row.customerName, phone: knowsPhone ? row.customerPhone : '' },
    isMine, area: areaOf(row.address), distanceKm: roundKm(metersBetween(own ? (sitters.get(own) ?? provider) : provider, row)),
    address: knowsPlace ? (row.address as Address) : null,
    startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(),
    routine: knowsWords ? row.routine : '', food: knowsWords ? row.food : '',
    // Medical words are between the owner and the sitter.
    medicine: knowsWords && reader !== 'admin' ? readSealed(row.medicine) : '',
    houseRules: knowsWords ? row.houseRules : '', rooms: knowsWords ? row.rooms : '', tasks: row.tasks,
    backup: knowsPlace ? { name: row.backupName, phone: row.backupPhone } : null,
    emergency: knowsPlace ? { vetName: row.vetName, vetPhone: row.vetPhone, limitPaise: row.vetLimitPaise } : null,
    access: { method: row.accessMethod as SittingDto['access']['method'], hasSecret: row.accessSecret !== '', minutesBefore: settings.codeMinutesBefore },
    accessLog: own !== null ? [] : row.looks.flatMap(({ createdAt, providerId, visitId }) => {
      const visit = row.visits.find(({ id }) => id === visitId)
      return visit ? [{ at: createdAt.toISOString(), sitter: person(providerId).name, visitFrom: visit.startsAt.toISOString() }] : []
    }),
    startCode: isOwner && isGoingOn(status) && status !== 'ready_for_pickup' && needsCode(row) ? row.startCode : null,
    needsCode: needsCode(row),
    visits: (isMine ? row.visits : mine(row.visits)).map((visit): SittingVisit => {
      const ticks = ticksOf(visit)
      const isMissed = visit.state === 'planned' && visit.endsAt <= now && row.paidOnlinePaise > 0
      return {
        id: visit.id, from: visit.startsAt.toISOString(), to: visit.endsAt.toISOString(), state: isMissed ? 'missed' : (visit.state as SittingVisit['state']), sitter: person(visit.providerId),
        checkedInAt: visit.checkedInAt?.toISOString() ?? null, checkInMeters: visit.checkInMeters, isArrivalAsked: visit.arrivalAskedAt !== null, isArrivalConfirmed: visit.arrivalConfirmedAt !== null,
        finishedAt: visit.finishedAt?.toISOString() ?? null, tasks: row.tasks.map((name, i) => ({ name, isDone: ticks[i]?.isDone ?? false, reason: ticks[i]?.reason ?? '' })),
        note: visit.note, photos: visit.photos, noEntry: visit.noEntryAt ? { at: visit.noEntryAt.toISOString(), note: visit.noEntryNote } : null,
        isLate: isGoingOn(status) && isLate(visit, settings.lateMinutes, now),
      }
    }),
    keys: mine(row.keys).map(({ id, providerId, receivedAt, receivedConfirmedAt, returnedAt, returnConfirmedAt }) => ({
      id, sitter: person(providerId), receivedAt: receivedAt.toISOString(), receivedConfirmedAt: receivedConfirmedAt?.toISOString() ?? null, returnedAt: returnedAt?.toISOString() ?? null,
      returnConfirmedAt: returnConfirmedAt?.toISOString() ?? null,
    })),
    isKeyOut: own === null ? row.isKeyOut : hasOwnKey,
    claims: mine(row.claims).map(({ id, kind, by, providerId, note, photos, amountPaise, status: state, answer, settledPaise, settledNote, createdAt }) =>
      ({ id, kind, by, sitter: person(providerId), note, photos, amountPaise, status: state, answer, settledPaise, settledNote, createdAt: createdAt.toISOString() }) as SittingClaim),
    replacement: asked && other
      ? {
          id: asked.id, status: asked.status as Replacement['status'], visits: comingVisits(row.visits, now).length, endsAt: asked.endsAt.toISOString(),
          sitter: { ...sitterCard(other, metersBetween(other, row)), phone: isOwner && asked.status === 'agreed' ? other.phone : '' },
        }
      : null,
    stopped: row.stoppedAt && isMine ? { at: row.stoppedAt.toISOString(), reason: row.stopReason } : null,
    report: row.report, readyAt: status === 'ready_for_pickup' || status === 'completed' ? (row.endedAt?.toISOString() ?? null) : null,
    replyBy: status === 'requested' ? row.replyBy.toISOString() : null,
    payBy: status === 'accepted' ? (row.payBy?.toISOString() ?? null) : null,
    visitPaise: row.visitPaise, totalPaise, paidOnlinePaise: row.paidOnlinePaise, duePaise,
    paymentStatus: duePaise > 0 ? 'due' : paymentStatusOf(totalPaise, { paidOnlinePaise: row.paidOnlinePaise, paidCashPaise: 0, refundPaise: 0 }, isOver(status)),
    canPayOnline: isOwner && duePaise > 0,
    canCancel, canEnd, canClaim: ['checked_in', 'in_care', 'emergency', 'ready_for_pickup'].includes(status) || (isOwner && isJustOver(row)),
    cancelRefundPaise: canCancel || canEnd ? Math.max(0, paidForVisits(row) - (done + lost) * row.visitPaise) : 0,
    refundPaise,
    earnPaise: paidVisits.length ? netTotal(paidVisits.length * row.visitPaise, paidVisits.at(-1)!.commissionBps) : 0,
    cancelReason: row.cancelReason, review, createdAt: row.createdAt.toISOString(),
  }
}

export async function sittingDtos(rows: SittingRow[], reader: Reader): Promise<SittingDto[]> {
  if (!rows.length) return []
  const people = [...new Set(rows.flatMap(({ sitterIds, replacements }) => [...sitterIds, ...replacements.slice(0, 1).map(({ providerId }) => providerId)]))]
  const [settings, reviews, providers] = await Promise.all([
    getSettings(), db.petReview.findMany({ where: { orderId: { in: rows.map(({ orderId }) => orderId) } } }), db.petProvider.findMany({ where: { id: { in: people } } }),
  ])
  const sitters = new Map(providers.map((one) => [one.id, one]))
  return rows.map((row) => {
    const review = reviews.find(({ orderId }) => orderId === row.orderId)
    return sittingDto(row, reader, { settings, sitters, review: review ? { rating: review.rating, comment: review.comment } : null })
  })
}
