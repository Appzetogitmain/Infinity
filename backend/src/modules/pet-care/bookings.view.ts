import type { Address } from '@contracts/addresses'
import type { BillLineDto, BookingDto, BookingState } from '@contracts/pet-care'
import type { PartnerBookingDto } from '@contracts/pet-care/partner'
import { db } from '@/config/database'
import type { PetProfile, Prisma } from '@/generated/prisma/client'
import { dayOf, plusMinutes } from './days'
import { billTotal, cancelRefund, heldOf, paymentStatusOf } from './money'
import { nextBookingStates, payableBooking } from './pet-care.flow'
import { readSealed } from './pets.service'
import { getSettings } from './settings.service'

const lineOrder = ['service', 'add_on', 'home_fee', 'extra', 'discount']

export const bookingParts = {
  order: true, pet: true, provider: true, service: true, pack: true, lines: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.PetBookingInclude
export type BookingRow = Prisma.PetBookingGetPayload<{ include: typeof bookingParts }>

export const petCard = (pet: PetProfile) => ({
  id: pet.id, name: pet.name, species: pet.species as BookingDto['pet']['species'], breed: pet.breed, size: pet.size as BookingDto['pet']['size'], photo: pet.photo,
})

/** Ended without the service: nothing is to be paid any more. */
const isOver = (status: string) => ['declined', 'refused', 'no_show', 'cancelled'].includes(status)
export const statusOf = ({ order }: Pick<BookingRow, 'order'>) => order.status as BookingState

/** From its start a lesson of a plan is finished or missed, which the trainer writes down. After a day without that, the owner can cancel it. */
export const isLessonRunning = ({ packId, startsAt, endsAt }: Pick<BookingRow, 'packId' | 'startsAt' | 'endsAt'>, now: Date) =>
  packId !== null && startsAt <= now && plusMinutes(endsAt, 24 * 60) > now

/** The bill as it is now. */
export function billOf(row: BookingRow) {
  const status = statusOf(row)
  const totalPaise = billTotal(row.lines as Pick<BillLineDto, 'amountPaise' | 'status'>[])
  return {
    totalPaise,
    duePaise: isOver(status) ? 0 : Math.max(0, totalPaise - heldOf(row)),
    paymentStatus: paymentStatusOf(totalPaise, row, isOver(status)),
  }
}

export async function bookingDtos(rows: BookingRow[]): Promise<BookingDto[]> {
  if (!rows.length) return []
  const now = new Date()
  const [{ freeCancelHours }, reviews, consents] = await Promise.all([
    getSettings(),
    db.petReview.findMany({ where: { orderId: { in: rows.map(({ orderId }) => orderId) } } }),
    db.petConsent.findMany({ where: { petId: { in: rows.map(({ petId }) => petId) }, endsAt: { gt: now } } }),
  ])
  return rows.map((row) => {
    const status = statusOf(row)
    const bill = billOf(row)
    const { provider } = row
    const review = reviews.find(({ orderId }) => orderId === row.orderId)
    const canCancel = nextBookingStates('customer', status).includes('cancelled') && !isLessonRunning(row, now)
    return {
      id: row.orderId,
      status,
      pet: petCard(row.pet),
      provider: {
        id: provider.id, name: provider.name, phone: provider.phone, image: provider.image, addressLine: provider.addressLine, area: provider.area,
        city: provider.city, location: { latitude: provider.latitude, longitude: provider.longitude },
      },
      service: { id: row.serviceId, type: row.service.serviceType as BookingDto['service']['type'], name: row.service.name },
      place: row.place as BookingDto['place'],
      address: row.address as Address | null,
      startsAt: row.startsAt.toISOString(),
      endsAt: row.endsAt.toISOString(),
      reason: readSealed(row.reason),
      photos: row.photos,
      replyBy: status === 'requested' ? row.replyBy.toISOString() : null,
      // Lines made together have the same time, so their kind says which comes first.
      lines: [...row.lines].sort((a, b) => lineOrder.indexOf(a.kind) - lineOrder.indexOf(b.kind)).map(({ id, kind, name, amountPaise, status: answer }) => ({ id, kind, name, amountPaise, status: answer }) as BillLineDto),
      ...bill,
      paidOnlinePaise: row.paidOnlinePaise,
      paidCashPaise: row.paidCashPaise,
      canPayOnline: bill.duePaise > 0 && payableBooking.includes(status),
      visitFeePaise: row.visitFeePaise,
      canCancel,
      cancelRefundPaise: canCancel
        ? cancelRefund({ by: 'customer', paidPaise: heldOf(row), visitFeePaise: row.visitFeePaise, startsAt: row.startsAt, now, freeCancelHours })
        : 0,
      refundPaise: row.refundPaise,
      cancelReason: row.cancelReason,
      refusalReason: (row.refusalReason || null) as BookingDto['refusalReason'],
      visitNote: readSealed(row.visitNote),
      prescription: readSealed(row.prescription),
      beforePhotos: row.beforePhotos,
      afterPhotos: row.afterPhotos,
      nextVisitOn: dayOf(row.nextVisitOn),
      sharesHealth: consents.some(({ petId, providerId }) => petId === row.petId && providerId === row.providerId),
      pack: row.pack && { id: row.pack.orderId, name: row.pack.name },
      review: review ? { rating: review.rating, comment: review.comment } : null,
      customer: { name: row.customerName, phone: row.customerPhone },
      createdAt: row.createdAt.toISOString(),
    }
  })
}

/** The phone number and the address of the customer come with the confirmation, and go with a cancellation. What the pet is like is there at once: the answer depends on it. */
export async function partnerBookingDtos(rows: BookingRow[]): Promise<PartnerBookingDto[]> {
  return (await bookingDtos(rows)).map((booking, index) => {
    const { pet } = rows[index]!
    const isHidden = ['requested', 'declined', 'cancelled'].includes(booking.status)
    return {
      ...booking,
      address: isHidden ? null : booking.address, area: booking.address ? `${booking.address.city} ${booking.address.pincode}` : '',
      customer: { ...booking.customer, phone: isHidden ? '' : booking.customer.phone },
      pet: {
        ...booking.pet, sex: pet.sex as PartnerBookingDto['pet']['sex'], birthDate: dayOf(pet.birthDate), weightGrams: pet.weightGrams,
        coat: pet.coat as PartnerBookingDto['pet']['coat'], temperament: pet.temperament as PartnerBookingDto['pet']['temperament'], behaviourNote: pet.behaviourNote,
      },
      canReadHealth: booking.sharesHealth && nextBookingStates('partner', booking.status).length > 0,
    }
  })
}
