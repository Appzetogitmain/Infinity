import type { Address } from '@contracts/addresses'
import type { ShopOrderDto, ShopOrderState } from '@contracts/pet-care/shop'
import { db } from '@/config/database'
import type { Prisma } from '@/generated/prisma/client'
import { dayOf, today } from './days'
import { paymentStatusOf } from './money'
import { nextProductStates } from './pet-care.flow'
import { noteDto } from './shop.notes'

/** How an order of the shop is shown to its owner, its seller and our team. */

export const orderParts = {
  order: true, provider: true, pet: true, vetNote: true, shopReturn: true, lines: { include: { batches: { include: { batch: true } } }, orderBy: { createdAt: 'asc' } },
} satisfies Prisma.PetShopOrderInclude
export type OrderRow = Prisma.PetShopOrderGetPayload<{ include: typeof orderParts }>
export type Reader = 'customer' | 'partner' | 'admin'

export const statusOf = ({ order }: { order: { status: string } }) => order.status as ShopOrderState
/** The seller took the order and has something to do with it, so the address and the phone are needed. */
const atWork: readonly ShopOrderState[] = ['packed', 'shipped', 'delivered', 'return_requested']
/** The seller looks at the note before packing. Afterwards it is no longer theirs to read. */
export const showsNote = (status: ShopOrderState) => status === 'placed' || atWork.includes(status)

export const dueNow = (row: OrderRow) => (statusOf(row) === 'awaiting_payment' && !row.paidOnlinePaise ? Number(row.order.totalPaise) : 0)
export const canReturn = (row: OrderRow) => statusOf(row) === 'delivered' && !row.shopReturn && row.returnUntil !== null && dayOf(row.returnUntil)! >= today()

/** A return that was agreed keeps that status when its order ends without the seller. */
const returnStatus = (status: ShopOrderState, back: string) => (back === 'approved' && status !== 'return_requested' ? 'timed_out' : back) as NonNullable<ShopOrderDto['return']>['status']

/** Before packing the seller sees only the town. */
function addressFor(row: OrderRow, isHidden: boolean): Address {
  const address = row.address as Address
  if (!isHidden) return address
  const near = (value: number) => Math.round(value * 10) / 10
  return {
    label: '', line: 'You see the address while you have the packed order', landmark: '', city: address.city, pincode: address.pincode,
    location: { latitude: near(address.location.latitude), longitude: near(address.location.longitude) },
  }
}

export async function orderDtos(rows: OrderRow[], reader: Reader): Promise<ShopOrderDto[]> {
  if (!rows.length) return []
  const reviews = await db.petReview.findMany({ where: { orderId: { in: rows.map(({ orderId }) => orderId) } } })
  return rows.map((row) => {
    const status = statusOf(row)
    const { provider, pet, shopReturn: back } = row
    const isHidden = reader === 'partner' && !atWork.includes(status)
    const totalPaise = Number(row.order.totalPaise)
    const review = reviews.find(({ orderId }) => orderId === row.orderId)
    const next = nextProductStates(reader, status)
    return {
      id: row.orderId, status,
      pet: { id: pet.id, name: pet.name, species: pet.species as ShopOrderDto['pet']['species'] },
      seller: { id: provider.id, name: provider.name, phone: provider.phone, city: provider.city },
      lines: row.lines.map((line) => ({
        id: line.id, offerId: line.offerId, productId: line.productId, variantId: line.variantId, category: line.category as ShopOrderDto['lines'][number]['category'],
        name: line.name, variant: line.variant, image: line.image, quantity: line.quantity, pricePaise: line.pricePaise,
        batches: line.batches.map(({ batch, quantity }) => ({ code: batch.code, expiresOn: dayOf(batch.expiresOn), quantity })),
        isStopped: line.batches.some(({ batch }) => batch.isStopped),
      })),
      address: addressFor(row, isHidden),
      itemsPaise: row.itemsPaise, deliveryPaise: row.deliveryPaise, totalPaise, paidPaise: row.paidOnlinePaise, duePaise: dueNow(row), refundPaise: row.refundPaise,
      paymentStatus: paymentStatusOf(totalPaise, { paidOnlinePaise: row.paidOnlinePaise, paidCashPaise: 0, refundPaise: row.refundPaise }, status !== 'awaiting_payment'),
      canPayOnline: reader === 'customer' && dueNow(row) > 0,
      payBy: status === 'awaiting_payment' ? row.payBy.toISOString() : null,
      packBy: status === 'placed' ? (row.packBy?.toISOString() ?? null) : null,
      vetNote: row.vetNote && (reader !== 'partner' || showsNote(status)) ? noteDto(row.vetNote) : null,
      carrier: row.carrier, trackingNumber: row.trackingNumber,
      packedAt: row.packedAt?.toISOString() ?? null, shippedAt: row.shippedAt?.toISOString() ?? null, deliveredAt: row.deliveredAt?.toISOString() ?? null,
      returnUntil: dayOf(row.returnUntil),
      returnableLineIds: canReturn(row) ? row.lines.map(({ id }) => id) : [],
      return: back && {
        kind: back.kind as 'return' | 'exchange', lineId: back.lineId, quantity: back.quantity, reason: back.reason as NonNullable<ShopOrderDto['return']>['reason'],
        note: back.note, photos: back.photos, status: returnStatus(status, back.status), answer: back.answer, wanted: back.wanted,
        carrier: back.carrier, trackingNumber: back.trackingNumber, refundPaise: back.refundPaise, createdAt: back.createdAt.toISOString(),
      },
      // Our team also ends one that is on the way or comes back.
      canCancel: next.includes('cancelled') || (reader === 'admin' && next.includes('returned')),
      cancelReason: row.cancelReason,
      review: review ? { rating: review.rating, comment: review.comment, fit: row.fit as NonNullable<ShopOrderDto['review']>['fit'] } : null,
      customer: { name: row.customerName, phone: isHidden ? '' : row.customerPhone },
      createdAt: row.createdAt.toISOString(),
    }
  })
}
