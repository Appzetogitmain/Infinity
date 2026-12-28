import type { Address } from '@contracts/addresses'
import { db } from '@/config/database'
import { pushClosed, pushRequest } from '@/core/notifications/push'

/** Pushes to the Vendor app. Customers get none yet: their app does not take any. */

const time = (at: Date) => at.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })

/** A new booking, to the partner it was asked from. */
export const tellBooking = (orderId: string) =>
  pushRequest(async () => {
    const row = await db.petBooking.findUniqueOrThrow({ where: { orderId }, include: { order: true, pet: true, provider: true, service: true } })
    if (row.order.status !== 'requested') return null
    return {
      to: [row.provider.ownerId],
      request: {
        key: orderId,
        title: `New booking: ${row.service.name}`,
        amountPaise: Number(row.order.totalPaise),
        line1: time(row.startsAt),
        line2: `${row.pet.name}, ${row.pet.species}, ${row.pet.size}`,
        accept: { path: `/pet-care/partner/providers/${row.providerId}/bookings/${orderId}/confirm` },
      },
    }
  })

/** A new walk, to one walker nearby. Each has an address of their own to accept it. */
export const tellWalk = (orderId: string, { id, ownerId }: { id: string; ownerId: string }) =>
  pushRequest(async () => {
    const row = await db.petWalk.findUniqueOrThrow({ where: { orderId }, include: { order: true } })
    if (row.order.status !== 'requested') return null
    return {
      to: [ownerId],
      request: {
        key: orderId,
        title: `Dog walk, ${row.minutes} minutes`,
        amountPaise: Number(row.order.totalPaise),
        line1: time(row.startsAt),
        line2: (row.address as Address).city,
        accept: { path: `/pet-care/partner/providers/${id}/walks/${orderId}/accept` },
      },
    }
  })

const day = (at: Date) => at.toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'UTC' })
/** A stay was asked for. */
export const tellStay = (orderId: string) =>
  pushRequest(async () => {
    const row = await db.petStay.findUniqueOrThrow({ where: { orderId }, include: { order: true, pet: true, provider: true, space: true } })
    if (row.order.status !== 'requested') return null
    return {
      to: [row.provider.ownerId],
      request: {
        key: orderId,
        title: `New stay: ${row.space.name}`,
        amountPaise: Number(row.order.totalPaise),
        line1: `${day(row.firstDay)} to ${day(row.lastDay)}`,
        line2: `${row.pet.name}, ${row.pet.species}, ${row.pet.size}`,
        accept: { path: `/pet-care/partner/providers/${row.providerId}/stays/${orderId}/accept` },
      },
    }
  })
export const closeStay = (orderId: string) =>
  pushClosed(orderId, async () => {
    const row = await db.petStay.findUnique({ where: { orderId }, include: { provider: true } })
    return row ? [row.provider.ownerId] : []
  })

/** It was answered or cancelled: the card leaves the phones that got it. */
export const closeRequest = (orderId: string) =>
  pushClosed(orderId, async () => {
    const row = await db.petBooking.findUnique({ where: { orderId }, include: { provider: true } })
    return row ? [row.provider.ownerId] : []
  })
export const closeWalk = (orderId: string, ownerIds: string[]) => pushClosed(orderId, async () => ownerIds)
