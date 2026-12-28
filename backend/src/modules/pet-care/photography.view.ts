import type { Address } from '@contracts/addresses'
import type { BookingState } from '@contracts/pet-care'
import type { Going, PartnerItem } from '@contracts/pet-care/features'
import {
  CHOICE_REMIND_DAYS, DELETE_WARN_DAYS, MAX_DATE_CHANGES, repeatMinutesOf, type ShootCard, type ShootDto, type ShootPackage, type ShootStage,
} from '@contracts/pet-care/photography'
import { db } from '@/config/database'
import type { Prisma } from '@/generated/prisma/client'
import { petCard } from './bookings.view'
import { addDays, dayOf, today } from './days'
import { isOver, isWaiting, lateDaysOf, lateOffOf, noPhotosBack, shootBill, shootRefund, stageOf } from './photography.rules'
import { readSealed } from './pets.service'
import { getSettings } from './settings.service'

export const cardParts = { order: true, pet: true, provider: true, changes: { orderBy: { createdAt: 'asc' } } } satisfies Prisma.PetShootInclude
export type CardRow = Prisma.PetShootGetPayload<{ include: typeof cardParts }>
export const shootParts = {
  ...cardParts, files: { orderBy: { createdAt: 'asc' } }, breaks: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.PetShootInclude
export type ShootRow = Prisma.PetShootGetPayload<{ include: typeof shootParts }>

export type Reader = 'customer' | 'partner' | 'admin'
export const statusOf = ({ order }: Pick<CardRow, 'order'>) => order.status as BookingState
export const stageFor = (row: CardRow) => stageOf(statusOf(row), row)
export type Terms = Omit<ShootPackage, 'id' | 'isActive'>
export const termsOf = ({ terms }: Pick<CardRow, 'terms'>) => terms as Terms
const iso = (date: Date | null) => date?.toISOString() ?? null

export function shootCard(row: CardRow, reader: Reader): ShootCard {
  const status = statusOf(row)
  const stage = stageFor(row)
  const { provider, pet } = row
  const address = row.address as Address | null
  const isPartner = reader === 'partner'
  // The partner has the phone number while there is work, and the address until the pictures are taken.
  const isTaken = ['confirmed', 'checked_in', 'in_service', 'completed'].includes(status)
  return {
    id: row.orderId, status, stage,
    package: { ...termsOf(row), id: row.packageId },
    pet: { ...petCard(pet), temperament: pet.temperament as ShootCard['pet']['temperament'], behaviourNote: pet.behaviourNote },
    provider: {
      id: provider.id, name: provider.name, phone: provider.phone, image: provider.image, addressLine: provider.addressLine, area: provider.area, city: provider.city,
      location: { latitude: provider.latitude, longitude: provider.longitude },
    },
    customer: { name: row.customerName, phone: isPartner && !isTaken ? '' : row.customerPhone },
    startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(), isRepeat: row.isRepeat, animals: row.animals, people: row.people,
    address: isPartner && !(isTaken && !row.shotAt) ? null : address, city: address?.city ?? provider.city,
    scares: readSealed(row.scares), treatsAllowed: row.treatsAllowed, noFlash: row.noFlash, allowsMarketing: row.allowsMarketing,
    replyBy: status === 'requested' ? row.replyBy.toISOString() : null,
    payBy: stage === 'to_pay' ? iso(row.payBy) : null,
    advancePaise: row.advancePaise, extraPhotos: row.extraPhotos, extraPaise: row.extraPaise, lateOffPaise: row.lateOffPaise,
    ...payOf(row, reader), paidPaise: row.paidOnlinePaise, refundPaise: row.refundPaise,
    shotAt: iso(row.shotAt), previewsAt: iso(row.previewsAt), chosenAt: iso(row.chosenAt),
    deliverBy: isOver(status) ? null : dayOf(row.deliverBy), lateDays: isOver(status) ? row.lateDays : lateDaysOf(row, today()), deliveredAt: iso(row.deliveredAt),
    keepUntil: dayOf(row.keepUntil), areFilesDeleted: row.filesDeletedAt !== null,
    cancelReason: row.cancelReason, createdAt: row.createdAt.toISOString(),
  }
}
function payOf(row: CardRow, reader: Reader) {
  const bill = shootBill(statusOf(row), row)
  return { ...bill, canPayOnline: reader === 'customer' && bill.duePaise > 0 }
}

/** Only the owner, only when everything is paid, and only as long as the photos are kept. */
export const canDownload = (row: CardRow, day = today()) =>
  stageFor(row) === 'delivered' && !shootBill(statusOf(row), row).duePaise && !row.filesDeletedAt && dayOf(row.keepUntil)! >= day

export async function shootDto(row: ShootRow, reader: Reader): Promise<ShootDto> {
  const now = new Date()
  const [{ freeCancelHours }, review, shown] = await Promise.all([
    getSettings(), db.petReview.findUnique({ where: { orderId: row.orderId } }), db.petPortfolioPhoto.findMany({ where: { orderId: row.orderId } }),
  ])
  const status = statusOf(row)
  const terms = termsOf(row)
  const isHere = status === 'checked_in' && row.arrivedAt !== null && !row.shotAt
  const canCancel = status === 'requested' || isWaiting(status, row)
  const seesPhotos = reader !== 'customer' || (row.previewsAt !== null && !isOver(status))
  return {
    ...shootCard(row, reader),
    startCode: reader === 'customer' && stageFor(row) === 'booked' ? row.startCode : null,
    canCancel,
    cancelRefundPaise: canCancel ? shootRefund(row, { by: 'customer', now, day: today(now), freeCancelHours }) : 0,
    changesLeft: terms.place === 'outdoor' && isWaiting(status, row) && row.startsAt > now ? Math.max(0, MAX_DATE_CHANGES - row.changes.length) : 0,
    changes: row.changes.map(({ by, weather, fromAt, toAt, createdAt }) => (
      { by: by as 'customer' | 'partner', weather: weather as ShootDto['changes'][number]['weather'], from: fromAt.toISOString(), to: toAt.toISOString(), at: createdAt.toISOString() }
    )),
    offer: isHere && row.offer && row.offerUntil && row.offerUntil > now
      ? { way: row.offer as 'repeat' | 'refund', startsAt: iso(row.offerStartsAt), minutes: repeatMinutesOf(terms.minutes), refundPaise: noPhotosBack(row), answerBy: row.offerUntil.toISOString() }
      : null,
    canRepeat: isHere && !row.isRepeat,
    noPhotosBackPaise: noPhotosBack(row),
    breaks: row.breaks.map(({ createdAt, endedAt }) => ({ startedAt: createdAt.toISOString(), endedAt: iso(endedAt) })),
    photos: seesPhotos ? row.files.map(({ id, isChosen, finalPath }) => ({ id, isChosen, hasFinal: finalPath !== '', isInPortfolio: shown.some(({ shootPhotoId }) => shootPhotoId === id) })) : [],
    choiceNote: row.choiceNote,
    canDownload: reader === 'customer' && canDownload(row),
    latePaise: lateOffOf(row, 1), maxLatePaise: lateOffOf(row, 10_000),
    review: review ? { rating: review.rating, comment: review.comment } : null,
  }
}

/* ---------- The first pages of the two apps ---------- */

/** The other side moved the date a short time ago. Nobody has to accept it, so it is said clearly. */
const wasMoved = ({ changes }: CardRow, by: 'customer' | 'partner') => {
  const last = changes.at(-1)
  return last?.by === by && Date.now() - last.createdAt.getTime() < 2 * 86_400_000
}

const place = { studio: 'in the studio', home: 'at home', outdoor: 'outdoors' }
const when = (date: Date) => date.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })
const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN')}`
const ended: Partial<Record<BookingState, string>> = { declined: 'Not possible', refused: 'Ended without photos', no_show: 'Missed', cancelled: 'Cancelled' }

const ownerWords: Record<ShootStage, string> = {
  asked: 'Waiting for an answer', to_pay: 'Accepted, please pay', booked: 'Confirmed', shooting: 'Session is going on', previews: 'Previews are being made', choosing: 'Previews are ready',
  editing: 'Photos are being edited', delivered: 'Photos are ready', over: 'Ended',
}
/** Loud again some time after the previews came, and before the photos are deleted. */
function askOf(row: CardRow, stage: ShootStage, duePaise: number, day: string) {
  if (row.offer && row.offerUntil! > new Date() && stage === 'shooting') return 'The photographer asks you something'
  if (stage === 'choosing') return today(row.previewsAt!) <= addDays(day, -CHOICE_REMIND_DAYS) ? 'Your previews still wait. Choose your photos' : 'Choose your photos'
  if (duePaise) return `${rupees(duePaise)} to pay`
  if (canDownload(row, day) && dayOf(row.keepUntil)! <= addDays(day, DELETE_WARN_DAYS)) return `Save your photos before ${dayWords(row.keepUntil!)}`
  return ''
}
const dayWords = (date: Date) => date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })

export function goingOf(row: CardRow): Going {
  const status = statusOf(row)
  const stage = stageFor(row)
  const ask = askOf(row, stage, shootBill(status, row).duePaise, today())
  return {
    feature: 'photography', id: row.orderId, title: `Photo session for ${row.pet.name}`, line: `${row.provider.name} · ${when(row.startsAt)}`,
    label: ended[status] ?? (stage === 'booked' && wasMoved(row, 'partner') ? 'Moved to a new date' : stage === 'booked' && row.isRepeat ? 'Second try' : ownerWords[stage]),
    tone: stage === 'over' ? 'off' : stage === 'delivered' ? 'done' : 'live', isCurrent: !['over', 'delivered'].includes(stage) || ask !== '', ask, at: row.startsAt.toISOString(),
  }
}

const partnerWords: Record<ShootStage, string> = {
  asked: 'New', to_pay: 'Waits for the advance', booked: 'Confirmed', shooting: 'Session is going on', previews: 'Send the previews', choosing: 'Owner chooses',
  editing: 'Send the edited photos', delivered: 'Delivered', over: 'Ended',
}
export function workOf(row: CardRow): PartnerItem {
  const stage = stageFor(row)
  const day = today()
  const isStarted = today(row.startsAt) <= day
  const isMoved = stage === 'booked' && wasMoved(row, 'customer')
  const isLate = row.deliverBy !== null && !row.deliveredAt && dayOf(row.deliverBy)! < day
  const owes = stage === 'previews' || stage === 'editing'
  return {
    feature: 'photography', id: row.orderId, title: `Photo session for ${row.pet.name}`,
    line: [row.customerName || 'Customer', `${when(row.startsAt)}, ${place[termsOf(row).place]}`, owes && row.deliverBy && `photos due ${dayWords(row.deliverBy)}`].filter(Boolean).join(' · '),
    label: isLate ? 'Photos are late' : isMoved ? 'Owner chose a new date' : stage === 'booked' && row.isRepeat ? 'Second try' : partnerWords[stage],
    tone: isLate ? 'danger' : stage === 'asked' || isMoved ? 'warning' : stage === 'delivered' ? 'success' : 'info',
    needsAnswer: stage === 'asked', isToday: stage === 'asked' || stage === 'delivered' || stage === 'shooting' || owes || isMoved || (stage === 'booked' && isStarted), at: row.startsAt.toISOString(),
  }
}
