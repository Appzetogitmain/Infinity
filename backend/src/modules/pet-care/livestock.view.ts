import type { Address } from '@contracts/addresses'
import type { BookingState } from '@contracts/pet-care'
import type { AdminFarmVisitDto, FarmVisitDto, FarmWords, TreatmentDto } from '@contracts/pet-care/livestock'
import { db } from '@/config/database'
import type { PetFarmNote, Prisma } from '@/generated/prisma/client'
import { dayOf } from './days'
import { farmCancelRefund, latestDay, suggestedStart, travelMinutes } from './livestock.rules'
import { heldOf, paymentStatusOf } from './money'
import { nextBookingStates, payableBooking } from './pet-care.flow'
import { readSealed } from './pets.service'
import { getSettings } from './settings.service'

export const visitParts = { order: true, provider: true, notes: { orderBy: { madeAt: 'asc' } } } satisfies Prisma.PetFarmVisitInclude
export type VisitRow = Prisma.PetFarmVisitGetPayload<{ include: typeof visitParts }>
export const statusOf = ({ order }: { order: { status: string } }) => order.status as BookingState

/** Ended without the service: nothing is to be paid any more. */
const isOver = (status: BookingState) => ['declined', 'refused', 'no_show', 'cancelled'].includes(status)
export const totalOf = (row: Pick<VisitRow, 'visitFeePaise' | 'animalsPaise' | 'travelPaise'>) => row.visitFeePaise + row.animalsPaise + row.travelPaise
export const dueOf = (row: Omit<VisitRow, 'notes' | 'provider'>) => (payableBooking.includes(statusOf(row)) ? Math.max(0, totalOf(row) - heldOf(row)) : 0)

export const wishOf = ({ wishDay, wishPart }: Pick<VisitRow, 'wishDay' | 'wishPart'>) => (wishDay ? { day: dayOf(wishDay)!, part: wishPart as NonNullable<FarmVisitDto['wish']>['part'] } : null)

export const noteDto = (note: PetFarmNote): TreatmentDto => ({
  id: note.id, clientId: note.clientId, animal: note.animal, finding: readSealed(note.finding), treatment: readSealed(note.treatment),
  medicine: note.medicine
    ? { name: readSealed(note.medicine), dose: readSealed(note.dose), courseDays: note.courseDays, milkUntil: dayOf(note.milkUntil), meatUntil: dayOf(note.meatUntil) }
    : null,
  vetName: note.vetName, registrationNumber: note.registrationNumber, madeAt: note.madeAt.toISOString(),
})
/** What was said about the animals. Only the owner and the vet read it without a reason. */
export const wordsOf = (row: VisitRow): FarmWords => ({ problem: readSealed(row.problem), photos: row.photos, advice: readSealed(row.advice), notes: row.notes.map(noteDto) })

type Plain = Omit<FarmVisitDto, keyof FarmWords>
async function plainDtos(rows: VisitRow[]): Promise<Plain[]> {
  if (!rows.length) return []
  const now = new Date()
  const [{ freeCancelHours }, reviews] = await Promise.all([getSettings(), db.petReview.findMany({ where: { orderId: { in: rows.map(({ orderId }) => orderId) } } })])
  return rows.map((row) => {
    const status = statusOf(row)
    const { provider } = row
    const address = row.address as Address
    const totalPaise = totalOf(row)
    const duePaise = dueOf(row)
    const wish = wishOf(row)
    const minutes = travelMinutes(row.distanceMeters)
    const canCancel = nextBookingStates('customer', status).includes('cancelled')
    const review = reviews.find(({ orderId }) => orderId === row.orderId)
    return {
      id: row.orderId, status, kind: row.kind as Plain['kind'], minutes: row.minutes,
      herd: { animal: row.animal as Plain['herd']['animal'], count: row.animalCount, farmName: row.farmName, tags: row.tags },
      provider: {
        id: provider.id, name: provider.name, phone: provider.phone, image: provider.image, area: provider.area, city: provider.city,
        location: { latitude: provider.latitude, longitude: provider.longitude }, vetName: provider.vetName, registrationNumber: provider.registrationNumber,
      },
      customer: { name: row.customerName, phone: row.customerPhone },
      address, city: address.city, distanceKm: Math.round(row.distanceMeters / 100) / 10, travelMinutes: minutes,
      isUrgent: row.isUrgent, isOutbreak: row.isOutbreak, wish,
      replyBy: status === 'requested' ? row.replyBy.toISOString() : null, isUnanswered: row.isUnanswered,
      suggestedAt: status === 'requested' ? suggestedStart(wish, minutes, now).toISOString() : null,
      startsAt: row.startsAt?.toISOString() ?? null, endsAt: row.endsAt?.toISOString() ?? null,
      visitFeePaise: row.visitFeePaise, animalsPaise: row.animalsPaise, travelPaise: row.travelPaise, totalPaise,
      paidOnlinePaise: row.paidOnlinePaise, paidCashPaise: row.paidCashPaise, duePaise,
      // Not to be paid yet is "due" too: only an end without the service makes it "not needed".
      paymentStatus: paymentStatusOf(totalPaise, row, isOver(status)),
      canPayOnline: duePaise > 0, canCancel,
      cancelRefundPaise: canCancel ? farmCancelRefund({ ...row, heldPaise: heldOf(row) }, 'customer', now, freeCancelHours) : 0,
      refundPaise: row.refundPaise, cancelReason: row.cancelReason, refusalReason: (row.refusalReason || null) as Plain['refusalReason'],
      checkedInAt: row.checkedInAt?.toISOString() ?? null, completedAt: row.completedAt?.toISOString() ?? null,
      milkUntil: latestDay(row.notes.map((note) => dayOf(note.milkUntil))), meatUntil: latestDay(row.notes.map((note) => dayOf(note.meatUntil))),
      followUpOn: dayOf(row.followUpOn),
      review: review ? { rating: review.rating, comment: review.comment } : null,
      createdAt: row.createdAt.toISOString(),
    }
  })
}

export const customerDtos = async (rows: VisitRow[]): Promise<FarmVisitDto[]> => (await plainDtos(rows)).map((visit, i) => ({ ...visit, ...wordsOf(rows[i]!) }))

/**
 * The way to the farm and the phone number come with the acceptance, and go again with a cancellation. The city and the distance are always
 * there: the answer depends on them. What the owner wrote is for the answer and for the visit, so without either it is gone.
 */
export const partnerDtos = async (rows: VisitRow[]): Promise<FarmVisitDto[]> =>
  (await customerDtos(rows)).map((visit, i) => {
    const isTaken = !['requested', 'declined', 'cancelled'].includes(visit.status)
    const mayRead = visit.status === 'requested' || rows[i]!.confirmedAt !== null
    return {
      ...visit,
      ...(isTaken ? {} : { address: null, customer: { ...visit.customer, phone: '' }, herd: { ...visit.herd, farmName: '' } }),
      ...(mayRead ? {} : { problem: '', photos: [] }),
    }
  })

export const adminDtos = async (rows: VisitRow[]): Promise<AdminFarmVisitDto[]> =>
  (await plainDtos(rows)).map((visit, i) => {
    const { notes, outbreakHandledAt, outbreakNote } = rows[i]!
    return { ...visit, noteCount: notes.length, outbreakHandledAt: outbreakHandledAt?.toISOString() ?? null, outbreakNote }
  })
