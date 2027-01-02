import type { Address } from '@contracts/addresses'
import type { WalkDto, WalkEvent, WalkState } from '@contracts/pet-care'
import { db } from '@/config/database'
import type { PetProfile, PetWalkEvent, Prisma } from '@/generated/prisma/client'
import { petCard } from './bookings.view'
import { ratingOf } from './discover.service'
import { cancelRefund, heldOf, paymentStatusOf } from './money'
import { nextWalkStates, payableWalk } from './pet-care.flow'
import { getSettings } from './settings.service'

export const walkParts = {
  order: true, provider: true, pets: { include: { pet: true } }, events: { orderBy: { at: 'asc' } },
} satisfies Prisma.PetWalkInclude
export type WalkRow = Prisma.PetWalkGetPayload<{ include: typeof walkParts }>

export const walkStatus = ({ order }: Pick<WalkRow, 'order'>) => order.status as WalkState
export const eventDto = ({ kind, note, at }: PetWalkEvent): WalkEvent => ({ kind: kind as WalkEvent['kind'], note, at: at.toISOString() })

/** A walker must know the temper of a dog before meeting it. */
export const dogCard = (pet: PetProfile) => ({ ...petCard(pet), temperament: pet.temperament as WalkDto['pets'][number]['temperament'], behaviourNote: pet.behaviourNote })

const isOver = (status: WalkState) => status === 'unfilled' || status === 'cancelled'
/** A walk nobody has now costs nothing to cancel, also when it was paid while another walker had it. */
export const feeOf = ({ providerId, visitFeePaise }: Pick<WalkRow, 'providerId' | 'visitFeePaise'>) => (providerId ? visitFeePaise : 0)

export function walkBill(row: WalkRow, status = walkStatus(row)) {
  const totalPaise = Number(row.order.totalPaise)
  return {
    totalPaise,
    duePaise: isOver(status) ? 0 : Math.max(0, totalPaise - heldOf(row)),
    paymentStatus: paymentStatusOf(totalPaise, row, isOver(status)),
  }
}

/** The codes are only for the owner, who reads them to the walker. */
export async function walkDtos(rows: WalkRow[], isOwner: boolean): Promise<WalkDto[]> {
  if (!rows.length) return []
  const now = new Date()
  const [{ freeCancelHours }, reviews] = await Promise.all([
    getSettings(), db.petReview.findMany({ where: { orderId: { in: rows.map(({ orderId }) => orderId) } } }),
  ])
  return rows.map((row) => {
    const status = walkStatus(row)
    const bill = walkBill(row)
    const { provider } = row
    const review = reviews.find(({ orderId }) => orderId === row.orderId)
    const canCancel = nextWalkStates('customer', status).includes('cancelled')
    return {
      id: row.orderId,
      status,
      pets: row.pets.map(({ pet }) => dogCard(pet)),
      walker: provider && {
        id: provider.id, name: provider.name, phone: provider.phone, image: provider.image, rating: ratingOf(provider), ratingCount: provider.ratingCount,
      },
      minutes: row.minutes as WalkDto['minutes'],
      startsAt: row.startsAt.toISOString(),
      address: row.address as Address,
      handlingNote: row.handlingNote,
      allowsGroup: row.allowsGroup,
      searchUntil: status === 'requested' ? row.searchUntil.toISOString() : null,
      startCode: isOwner && status === 'assigned' ? row.startCode : null,
      returnCode: isOwner && ['pet_received', 'in_progress', 'incident'].includes(status) ? row.returnCode : null,
      startedAt: row.startedAt?.toISOString() ?? null,
      returnedAt: row.returnedAt?.toISOString() ?? null,
      startPhoto: row.startPhoto,
      returnPhoto: row.returnPhoto,
      summary:
        status === 'returned'
          ? {
              meters: row.meters,
              minutes: row.startedAt && row.returnedAt ? Math.round((row.returnedAt.getTime() - row.startedAt.getTime()) / 60_000) : 0,
              note: row.returnNote,
              events: row.events.map(eventDto),
            }
          : null,
      ...bill,
      paidOnlinePaise: row.paidOnlinePaise,
      paidCashPaise: row.paidCashPaise,
      canPayOnline: bill.duePaise > 0 && payableWalk.includes(status),
      visitFeePaise: row.visitFeePaise,
      canCancel,
      cancelRefundPaise: canCancel
        ? cancelRefund({ by: 'customer', paidPaise: heldOf(row), visitFeePaise: feeOf(row), startsAt: row.startsAt, now, freeCancelHours })
        : 0,
      refundPaise: row.refundPaise,
      cancelReason: row.cancelReason,
      review: review ? { rating: review.rating, comment: review.comment } : null,
      customer: { name: row.customerName, phone: row.customerPhone },
      createdAt: row.createdAt.toISOString(),
    }
  })
}

/** For the walker. The phone number of the owner goes with a cancellation. */
export const walkerDtos = async (rows: WalkRow[]): Promise<WalkDto[]> =>
  (await walkDtos(rows, false)).map((walk) => (walk.status === 'cancelled' ? { ...walk, customer: { ...walk.customer, phone: '' } } : walk))
