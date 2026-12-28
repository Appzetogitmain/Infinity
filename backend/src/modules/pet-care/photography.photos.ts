import { KEEP_ENDED_DAYS, MAX_PREVIEWS, type ChoosePhotos } from '@contracts/pet-care/photography'
import { db } from '@/config/database'
import { ApiError } from '@/utils/ApiError'
import type { About } from './features'
import type { Sold } from './money'
import { addDays, dateOf, plusMinutes, today } from './days'
import { publishPhoto, removePaper, savePrivatePhoto } from './files'
import { checkPortfolioRoom, dropPublic } from './photography.catalog'
import { closeShoot } from './photography.push'
import { isOver, lateDaysOf, lateOffOf, shootBill } from './photography.rules'
import { tellCustomer } from './notices'
import { change, find, ignoreConflict, lockOrder, move, read, type Tx, type Whose } from './photography.service'
import { canDownload, stageFor, statusOf, termsOf, type ShootRow } from './photography.view'
import { getSettings } from './settings.service'

/** The photos of a session, from the previews to the day they are deleted, and what the other parts of Pet Care ask about sessions. */

type Upload = { buffer: Buffer; originalname: string } | undefined
const mustBeAt = (row: ShootRow, stage: ReturnType<typeof stageFor>, text: string) => {
  if (stageFor(row) !== stage) throw ApiError.conflict(text, 'INVALID_TRANSITION')
}
const photoOf = (row: ShootRow, photoId: string) => {
  const photo = row.files.find(({ id }) => id === photoId)
  if (!photo) throw ApiError.notFound('Photo')
  return photo
}
/** A file has the name of its bytes, so the same photo twice is one file. It goes only when nothing uses it. */
async function dropUnused(orderId: string, filePath: string) {
  if (filePath && !(await db.petShootPhoto.count({ where: { orderId, OR: [{ previewPath: filePath }, { finalPath: filePath }] } }))) await removePaper(filePath)
}

/* ---------- Previews ---------- */

const previewsClosed = 'Previews can be changed after the session and before they are sent.'

export async function addPreview(providerId: string, id: string, file: Upload) {
  mustBeAt(await find(id, { providerId }), 'previews', previewsClosed)
  const previewPath = await savePrivatePhoto(id, 'preview', file)
  try {
    await change(id, async (tx, row) => {
      mustBeAt(row, 'previews', previewsClosed)
      // Sent again after a bad network, it is still one photo.
      if (row.files.some((one) => one.previewPath === previewPath)) return {}
      if (row.files.length >= MAX_PREVIEWS) throw ApiError.conflict(`At most ${MAX_PREVIEWS} previews.`, 'TOO_MANY_PHOTOS')
      await tx.petShootPhoto.create({ data: { orderId: id, previewPath } })
      return {}
    })
  } catch (error) {
    await dropUnused(id, previewPath)
    throw error
  }
  return read(id, { providerId })
}
export async function removePreview(providerId: string, id: string, photoId: string) {
  const { previewPath } = photoOf(await find(id, { providerId }), photoId)
  await change(id, async (tx, row) => {
    mustBeAt(row, 'previews', previewsClosed)
    await tx.petShootPhoto.deleteMany({ where: { id: photoId, orderId: id } })
    return {}
  })
  await dropUnused(id, previewPath)
  return read(id, { providerId })
}
/** From now on the owner chooses, and no day of that counts as late. */
export async function sendPreviews(providerId: string, id: string) {
  const { order } = await find(id, { providerId })
  await change(id, async (_tx, row) => {
    mustBeAt(row, 'previews', previewsClosed)
    const { photos } = termsOf(row)
    if (row.files.length < photos) throw ApiError.conflict(`Add at least ${photos} previews. So many photos are in the package.`, 'TOO_FEW_PHOTOS')
    return { previewsAt: new Date(), lateDays: lateDaysOf(row, today()), deliverBy: null }
  })
  tellCustomer(order.customerId, id, 'Choose your photos', 'The previews of your session are in the app.')
  return read(id, { providerId })
}

/** The private file, for whoever may see it now. */
export async function fileOf(id: string, photoId: string, whose: Whose, kind: 'preview' | 'final') {
  const row = await find(id, whose)
  const photo = photoOf(row, photoId)
  if (row.filesDeletedAt) throw ApiError.notFound('Photo')
  const isOwner = whose !== null && 'customerId' in whose
  if (kind === 'preview') {
    if (isOwner && (!row.previewsAt || isOver(statusOf(row)))) throw ApiError.notFound('Photo')
    return photo.previewPath
  }
  if (!isOwner || !photo.isChosen || !photo.finalPath) throw ApiError.notFound('Photo')
  if (!canDownload(row)) throw ApiError.conflict('The photos open when everything is paid.', 'NOT_PAID')
  return photo.finalPath
}

/* ---------- The choice ---------- */

/** The number of the package, or more at the price for each extra photo. */
export async function choose(customerId: string, id: string, { photoIds, note, expectedExtraPaise }: ChoosePhotos) {
  await find(id, { customerId })
  await change(id, async (tx, row) => {
    mustBeAt(row, 'choosing', 'The photos cannot be chosen now.')
    for (const photoId of photoIds) photoOf(row, photoId)
    const { photos, extraPhotoPaise, deliveryDays } = termsOf(row)
    if (photoIds.length < photos) throw ApiError.validation({ photoIds: `Choose ${photos} photos.` })
    const extraPhotos = photoIds.length - photos
    const extraPaise = extraPhotos * extraPhotoPaise
    if (extraPaise !== expectedExtraPaise) throw ApiError.conflict('The price has changed. Please check it again.', 'PRICE_CHANGED')
    await tx.petShootPhoto.updateMany({ where: { orderId: id, id: { in: photoIds } }, data: { isChosen: true } })
    await tx.order.update({ where: { id }, data: { totalPaise: row.pricePaise + extraPaise } })
    return { chosenAt: new Date(), choiceNote: note, extraPhotos, extraPaise, deliverBy: dateOf(addDays(today(), deliveryDays)) }
  }, (tx) => lockOrder(tx, id))
  return read(id, { customerId })
}

/* ---------- The edited photos ---------- */

const editingClosed = 'Edited photos can be added once the owner has chosen, until they are delivered.'

export async function addFinal(providerId: string, id: string, photoId: string, file: Upload) {
  const found = await find(id, { providerId })
  mustBeAt(found, 'editing', editingClosed)
  photoOf(found, photoId)
  const finalPath = await savePrivatePhoto(id, 'final', file)
  let old = ''
  try {
    await change(id, async (tx, row) => {
      mustBeAt(row, 'editing', editingClosed)
      const photo = photoOf(row, photoId)
      if (!photo.isChosen) throw ApiError.conflict('The owner did not choose this photo.', 'NOT_CHOSEN')
      if (row.files.some((one) => one.id !== photoId && one.finalPath === finalPath)) throw ApiError.validation({ file: 'You have already sent this file for another photo.' })
      old = photo.finalPath
      await tx.petShootPhoto.update({ where: { id: photoId }, data: { finalPath } })
      return {}
    })
  } catch (error) {
    await dropUnused(id, finalPath)
    throw error
  }
  if (old !== finalPath) await dropUnused(id, old)
  return read(id, { providerId })
}

const toCompleted = (id: string) => move({ id, to: 'completed', actor: 'system' })

/** All chosen photos are there. Late days are taken off the bill, and what was paid too much goes back to the balance. */
export async function deliver(actorId: string, providerId: string, id: string) {
  await find(id, { providerId })
  const { keepDays } = (await getSettings()).photography
  await move({
    id, to: 'in_service', actor: 'partner', actorId,
    save: async (_tx, row) => {
      mustBeAt(row, 'editing', 'The photos cannot be delivered now.')
      const missing = row.files.filter(({ isChosen, finalPath }) => isChosen && !finalPath).length
      if (missing) throw ApiError.conflict(missing === 1 ? '1 edited photo is missing.' : `${missing} edited photos are missing.`, 'PHOTOS_MISSING')
      const lateDays = lateDaysOf(row, today())
      const lateOffPaise = lateOffOf(row, lateDays)
      const { totalPaise } = shootBill(statusOf(row), { ...row, lateOffPaise })
      return { deliveredAt: new Date(), lateDays, lateOffPaise, refundPaise: Math.max(0, row.paidOnlinePaise - totalPaise), keepUntil: dateOf(addDays(today(), keepDays)) }
    },
  })
  await toCompleted(id)
  return read(id, { providerId })
}

/* ---------- Showing a photo as past work ---------- */

/** Off takes the photos of this session out of the portfolio at once. */
export async function setMarketing(customerId: string, id: string, isAllowed: boolean) {
  await find(id, { customerId })
  let gone: string[] = []
  await change(id, async (tx) => {
    if (!isAllowed) {
      gone = (await tx.petPortfolioPhoto.findMany({ where: { orderId: id } })).map(({ photo }) => photo)
      await tx.petPortfolioPhoto.deleteMany({ where: { orderId: id } })
    }
    return { allowsMarketing: isAllowed }
  })
  if (gone.length) await dropPublic(gone)
  return read(id, { customerId })
}

export async function publish(providerId: string, id: string, photoId: string, words: string) {
  await find(id, { providerId })
  await checkPortfolioRoom(providerId)
  // Under the lock of the session, so a permission that is taken back at this moment also takes this photo away.
  await change(id, async (tx, row) => {
    if (!row.allowsMarketing) throw ApiError.conflict('The owner does not allow photos of this session to be shown.', 'NOT_ALLOWED')
    const { finalPath } = photoOf(row, photoId)
    if (stageFor(row) !== 'delivered' || !finalPath || row.filesDeletedAt) throw ApiError.conflict('Only a delivered photo can be shown.', 'NOT_DELIVERED')
    if (await tx.petPortfolioPhoto.count({ where: { shootPhotoId: photoId } })) return {}
    const { place, style } = termsOf(row)
    await tx.petPortfolioPhoto.create({ data: { providerId, photo: await publishPhoto(finalPath), place, style, words, orderId: id, shootPhotoId: photoId } })
    return {}
  })
  return read(id, { providerId })
}

/* ---------- What the rest of Pet Care asks ---------- */

export async function aboutShoot(orderId: string): Promise<About | null> {
  const row = await db.petShoot.findUnique({ where: { orderId }, include: { order: true } })
  return row && { providerId: row.providerId, customerId: row.order.customerId, customerName: row.customerName, status: row.order.status }
}
/** Only what ended for good. A fee that was kept counts too. */
export async function earnedShoots(client: Tx, providerId?: string): Promise<(Sold & { providerId: string })[]> {
  const rows = await client.petShoot.findMany({
    where: { ...(providerId ? { providerId } : {}), paidOnlinePaise: { gt: 0 }, order: { status: { in: ['completed', 'refused', 'no_show', 'cancelled'] } } },
  })
  return rows.map((row) => ({ providerId: row.providerId, paidOnlinePaise: row.paidOnlinePaise, paidCashPaise: 0, refundPaise: row.refundPaise, commissionBps: row.commissionBps }))
}

const open = { status: { in: ['confirmed', 'checked_in'] } }
/** Photos that should have come, and sessions that nobody started or cancelled. */
export const countLate = () => db.petShoot.count({ where: { deliveredAt: null, deliverBy: { lt: dateOf(today())! }, order: open } })
export const countForgotten = () => db.petShoot.count({ where: { arrivedAt: null, startsAt: { lt: plusMinutes(new Date(), -24 * 60) }, order: open } })

/* ---------- Time limits ---------- */

const some = 200
export async function keepShootLimits() {
  const now = new Date()
  const unanswered = await db.petShoot.findMany({ where: { replyBy: { lt: now }, order: { status: 'requested' } }, take: some })
  for (const { orderId } of unanswered) {
    const reason = 'The photographer did not answer in time.'
    await move({ id: orderId, to: 'declined', actor: 'system', reason, save: async () => ({ cancelReason: reason }) }).then(() => closeShoot(orderId), ignoreConflict)
  }

  const unpaid = await db.petShoot.findMany({ where: { payBy: { lt: now }, paidOnlinePaise: 0, advancePaise: { gt: 0 }, order: { status: 'confirmed' } }, take: some })
  for (const { orderId } of unpaid) {
    const reason = 'The advance was not paid in time.'
    await move({
      id: orderId, to: 'cancelled', actor: 'system', reason,
      // The money may have come at this very moment.
      save: async (_tx, row) => {
        mustBeAt(row, 'to_pay', reason)
        return { cancelReason: reason, keepUntil: dateOf(addDays(today(), KEEP_ENDED_DAYS)) }
      },
    }).catch(ignoreConflict)
  }

  // The server stopped between the two steps of a delivery.
  const halfway = await db.petShoot.findMany({ where: { order: { status: 'in_service' } }, take: some })
  for (const { orderId } of halfway) await toCompleted(orderId).catch(ignoreConflict)

  // The files go first: when this stops halfway, the next run does the rest.
  const old = await db.petShoot.findMany({ where: { filesDeletedAt: null, keepUntil: { lt: dateOf(today())! } }, include: { files: true }, take: some })
  for (const { orderId, files } of old) {
    for (const { previewPath, finalPath } of files) for (const filePath of [previewPath, finalPath]) if (filePath) await removePaper(filePath)
    await db.petShoot.update({ where: { orderId }, data: { filesDeletedAt: now } })
  }
}
