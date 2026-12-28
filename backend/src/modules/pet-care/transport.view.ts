import type { Address } from '@contracts/addresses'
import type { PetDto, Size, WalkState } from '@contracts/pet-care'
import { isIntercity, type AbsentPlan, type TripDto, type TripEventKind } from '@contracts/pet-care/transport'
import { db } from '@/config/database'
import type { PetProfile, PetTrip, Prisma } from '@/generated/prisma/client'
import { petCard } from './bookings.view'
import { plusMinutes } from './days'
import { ratingOf } from './discover.service'
import { heldOf, paymentStatusOf } from './money'
import { nextWalkStates, payableWalk } from './pet-care.flow'
import { readSealed } from './pets.service'
import { getSettings } from './settings.service'
import { agreedWait, cancelRefundOf, dropWait, isFreeToCancel, isTripLate, pickupSince, pickupWait, totalOf } from './transport.rules'

export const tripParts = {
  order: true, pet: true, provider: true, vehicle: true, events: { orderBy: { at: 'asc' } }, handovers: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.PetTripInclude
export type TripRow = Prisma.PetTripGetPayload<{ include: typeof tripParts }>

/** With the driver, on the way or not. */
export const onBoard: readonly WalkState[] = ['pet_received', 'in_progress', 'incident']
export const activeTrip: readonly WalkState[] = ['assigned', ...onBoard]
export const tripStatus = ({ order }: { order: { status: string } }) => order.status as WalkState
const isOver = (status: WalkState) => status === 'unfilled' || status === 'cancelled'

export function tripBill(row: PetTrip, status: WalkState) {
  const totalPaise = totalOf(row)
  return { totalPaise, duePaise: isOver(status) ? 0 : Math.max(0, totalPaise - heldOf(row)), paymentStatus: paymentStatusOf(totalPaise, row, isOver(status)) }
}

/** What a driver must know before meeting the pet. */
export const passengerCard = (pet: PetProfile) =>
  ({ ...petCard(pet), weightGrams: pet.weightGrams, temperament: pet.temperament as PetDto['temperament'], behaviourNote: pet.behaviourNote })

const placeDto = (value: Prisma.JsonValue, isShown: boolean): TripDto['pickup'] => {
  const { label, line, landmark, city, pincode, location } = value as Address
  return isShown ? { label, line, landmark, city, pincode, location } : { label: '', line: '', landmark: '', city, pincode, location: null }
}

function waitingOf(row: TripRow, status: WalkState, now: Date): TripDto['waiting'] {
  const isPickup = status === 'assigned'
  const since = isPickup ? pickupSince(row) : (status === 'in_progress' || status === 'incident') && !row.backAt ? row.dropArrivedAt : null
  if (!since) return null
  return {
    place: isPickup ? 'pickup' : 'drop', since: since.toISOString(), freeUntil: plusMinutes(since, row.freeWaitMinutes).toISOString(),
    paise: isPickup ? pickupWait(row, now) : dropWait(row, now), backFrom: isPickup ? null : plusMinutes(since, agreedWait(row)).toISOString(),
  }
}

/** Who reads it: the owner, our team, or one partner. */
export type Viewer = 'customer' | 'admin' | { providerId: string }

export async function tripDtos(rows: TripRow[], viewer: Viewer): Promise<TripDto[]> {
  if (!rows.length) return []
  const now = new Date()
  const asked = rows.flatMap(({ nextVehicleId }) => nextVehicleId ?? [])
  const [{ freeCancelHours, transport }, reviews, vehicles] = await Promise.all([
    getSettings(), db.petReview.findMany({ where: { orderId: { in: rows.map(({ orderId }) => orderId) } } }),
    asked.length ? db.petVehicle.findMany({ where: { id: { in: asked } }, include: { provider: true } }) : [],
  ])
  const reader = typeof viewer === 'object' ? viewer.providerId : null
  return Promise.all(rows.map(async (row) => {
    const status = tripStatus(row)
    const { provider, vehicle, pet } = row
    const isOnBoard = onBoard.includes(status)
    const isNext = reader !== null && isOnBoard && row.nextProviderId === reader && row.providerId !== reader
    // Whoever only comes to take the pet over gets the addresses and the phone numbers when the pet is theirs.
    const isShown = reader === null || row.providerId === reader
    const meetAt = isNext ? await db.petTripPoint.findFirst({ where: { orderId: row.orderId }, orderBy: { at: 'desc' } }) : null
    const next = isOnBoard ? vehicles.find(({ id }) => id === row.nextVehicleId) : undefined
    const bill = tripBill(row, status)
    const canCancel = nextWalkStates('customer', status).includes('cancelled')
    const review = reviews.find(({ orderId }) => orderId === row.orderId)
    const isMoving = (status === 'in_progress' || status === 'incident') && row.startedAt !== null
    const lastBreak = row.events.filter(({ kind }) => kind === 'water').at(-1)?.at ?? row.startedAt
    const person = (name: string, phone: string) => ({ name, phone: isShown ? phone : '' })
    return {
      id: row.orderId, status, pet: passengerCard(pet),
      driver: provider && { id: provider.id, name: provider.name, phone: provider.phone, image: provider.image, rating: ratingOf(provider), ratingCount: provider.ratingCount },
      vehicle: vehicle && { name: vehicle.name, plate: vehicle.plate, hasAc: vehicle.hasAc },
      pickup: placeDto(row.pickup, isShown), drop: placeDto(row.drop, isShown),
      startsAt: row.startsAt.toISOString(), isPlanned: row.isPlanned, meters: row.meters, minutes: row.minutes,
      travelsAlong: row.travelsAlong, isOwnCarrier: row.isOwnCarrier, crateSize: row.crateSize as Size, handlingNote: readSealed(row.handlingNote),
      isIntercity: isIntercity(row.pickup as Address, row.drop as Address),
      receiver: person(row.receiverName, row.receiverPhone),
      ifAbsent: { plan: row.absentPlan as AbsentPlan, waitMinutes: row.waitMinutes, contact: row.absentPlan === 'contact' ? person(row.contactName, row.contactPhone) : null },
      searchUntil: status === 'requested' ? row.searchUntil.toISOString() : null,
      startCode: viewer === 'customer' && status === 'assigned' ? row.startCode : null,
      returnCode: viewer === 'customer' && isOnBoard ? row.returnCode : null,
      swapCode: next && (viewer === 'customer' || row.providerId === reader) ? row.swapCode : null,
      receivedAt: row.receivedAt?.toISOString() ?? null, startedAt: row.startedAt?.toISOString() ?? null, returnedAt: row.returnedAt?.toISOString() ?? null,
      startPhoto: row.startPhoto, returnPhoto: row.returnPhoto, returnNote: row.returnNote,
      handovers: row.handovers.map(({ fromName, toName, photo, createdAt }) => ({ from: fromName, to: toName, photo, at: createdAt.toISOString() })),
      isBack: row.backAt !== null,
      waiting: waitingOf(row, status, now),
      breakDueAt: isMoving && lastBreak ? plusMinutes(lastBreak, transport.breakMinutes).toISOString() : null,
      needsVehicle: isOnBoard && row.needsVehicleAt !== null,
      next: next ? { name: next.provider.name, phone: next.provider.phone, vehicle: next.name, plate: next.plate } : null,
      isNext, meetAt: meetAt && { latitude: meetAt.latitude, longitude: meetAt.longitude },
      isLate: isTripLate(row, status, now),
      drivenMeters: row.drivenMeters,
      events: row.events.map(({ kind, note, at }) => ({ kind: kind as TripEventKind, note, at: at.toISOString() })),
      lines: [
        ['Start of the trip', row.basePaise], [`${(row.meters / 1000).toFixed(1)} km`, row.kmPaise], ['Crate', row.cratePaise],
        ['Waiting at the pickup', row.pickupWaitPaise], ['Waiting at the drop', row.dropWaitPaise], ['Way back', row.backPaise],
      ].filter((line): line is [string, number] => Number(line[1]) > 0).map(([name, amountPaise]) => ({ name, amountPaise })),
      cancelFeePaise: row.cancelFeePaise,
      ...bill,
      paidOnlinePaise: row.paidOnlinePaise, paidCashPaise: row.paidCashPaise,
      canPayOnline: bill.duePaise > 0 && payableWalk.includes(status),
      canCancel,
      cancelRefundPaise: canCancel ? cancelRefundOf(heldOf(row), row.cancelFeePaise, isFreeToCancel(row, status, freeCancelHours, now)) : 0,
      refundPaise: row.refundPaise, cancelReason: row.cancelReason,
      review: review ? { rating: review.rating, comment: review.comment } : null,
      customer: person(row.customerName, row.customerPhone),
      createdAt: row.createdAt.toISOString(),
    }
  }))
}
