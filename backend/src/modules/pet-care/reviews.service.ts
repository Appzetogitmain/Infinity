import type { ReviewDto, ReviewInput } from '@contracts/pet-care'
import type { AdminReviewDto } from '@contracts/pet-care/admin'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { ApiError } from '@/utils/ApiError'
import { aboutOrder } from './features'

/** Stars after finished work. The partner keeps the sum, so a list of partners needs no counting. */

export const latestReviews = async (providerId: string): Promise<ReviewDto[]> =>
  (await db.petReview.findMany({ where: { providerId, isHidden: false }, orderBy: { createdAt: 'desc' }, take: 30 })).map(
    ({ rating, comment, customerName, createdAt }) => ({ rating, comment, customerName, createdAt: createdAt.toISOString() })
  )

export async function reviewOf(customerId: string, orderId: string, { rating, comment }: ReviewInput) {
  const mine = { orderId, order: { customerId } }
  const done = (await db.petBooking.findFirst({ where: mine, include: { order: true } })) ?? (await db.petWalk.findFirst({ where: mine, include: { order: true } })) ??
    (await db.petStay.findFirst({ where: mine, include: { order: true } }))
  const other = done ? undefined : await aboutOrder(orderId)
  if (!done && other?.customerId !== customerId) throw ApiError.notFound('Booking')
  const { providerId, customerName } = (done ?? other)!
  const isFinished = done ? ['completed', 'returned'].includes(done.order.status) : other!.canRate.includes(other!.status)
  if (!providerId || !isFinished) throw ApiError.conflict('You can rate it once it is finished.', 'NOT_FINISHED')
  await db.$transaction(async (tx) => {
    const { count } = await tx.petReview.createMany({ data: [{ orderId, providerId, customerName, rating, comment }], skipDuplicates: true })
    if (!count) throw ApiError.conflict('You have already rated this.', 'ALREADY_RATED')
    await tx.petProvider.update({ where: { id: providerId }, data: { ratingSum: { increment: rating }, ratingCount: { increment: 1 } } })
  })
}

export async function listAll(): Promise<AdminReviewDto[]> {
  const rows = await db.petReview.findMany({ include: { provider: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take: 1000 })
  return rows.map(({ orderId, provider, customerName, rating, comment, isHidden, createdAt }) => ({
    orderId, provider: provider.name, customerName, rating, comment, isHidden, createdAt: createdAt.toISOString(),
  }))
}

/** A hidden review is not shown and its stars no longer count. */
export async function setHidden(staffId: string, orderId: string, isHidden: boolean) {
  await db.$transaction(async (tx) => {
    const row = await tx.petReview.findUnique({ where: { orderId } })
    if (!row) throw ApiError.notFound('Review')
    const { count } = await tx.petReview.updateMany({ where: { orderId, isHidden: !isHidden }, data: { isHidden } })
    if (!count) return
    const by = isHidden ? -1 : 1
    await tx.petProvider.update({ where: { id: row.providerId }, data: { ratingSum: { increment: by * row.rating }, ratingCount: { increment: by } } })
  })
  await recordAudit(staffId, 'pet-care.review.hide', 'pet_review', orderId, { isHidden })
  return listAll()
}
