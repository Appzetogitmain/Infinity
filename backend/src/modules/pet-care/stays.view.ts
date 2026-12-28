import type { BillLineDto } from '@contracts/pet-care'
import type { StayDto, StayLine, StayState } from '@contracts/pet-care/stays'
import type { PetCareSettings } from '@contracts/pet-care/admin'
import { db } from '@/config/database'
import type { PetTrial, Prisma } from '@/generated/prisma/client'
import { petCard } from './bookings.view'
import { addDays, dayOf, today } from './days'
import { billTotal, heldOf, paymentStatusOf } from './money'
import { inCare, nextStayStates, payableStay } from './pet-care.flow'
import { readSealed } from './pets.service'
import { getSettings } from './settings.service'
import { isUpdateMissing, nightsOf, nightsToPay, stayRefund } from './stays.rules'

export const stayParts = {
  order: true, pet: true, provider: true, space: true, lines: { orderBy: { createdAt: 'asc' } }, updates: { orderBy: { createdAt: 'desc' } }, contacts: true, pack: true,
} satisfies Prisma.PetStayInclude
export type StayRow = Prisma.PetStayGetPayload<{ include: typeof stayParts }>

/** A weekly payment that is open for longer than this is late. */
const LATE_DAYS = 2

export const stayStatus = ({ order }: Pick<StayRow, 'order'>) => order.status as StayState
const isOver = (status: StayState) => status === 'declined' || status === 'cancelled'
/** Stays are paid online only. */
export const paidFor = ({ paidOnlinePaise, refundPaise }: Pick<StayRow, 'paidOnlinePaise' | 'refundPaise'>) => heldOf({ paidOnlinePaise, paidCashPaise: 0, refundPaise })

/** The bill as it is on this day. In care, the nights of the coming weeks are not asked for yet. */
export function stayBill(row: StayRow, day = today()) {
  const status = stayStatus(row)
  const nights = nightsOf(dayOf(row.firstDay)!, dayOf(row.lastDay)!)
  const totalPaise = billTotal(row.lines as Pick<BillLineDto, 'amountPaise' | 'status'>[])
  const isWeekly = status !== 'ready_for_pickup' && status !== 'completed'
  const laterPaise = isWeekly ? (nights - nightsToPay(nights, dayOf(row.firstDay)!, day)) * row.nightPaise : 0
  return {
    nights, totalPaise,
    duePaise: payableStay.includes(status) ? Math.max(0, totalPaise - laterPaise - paidFor(row)) : 0,
    paymentStatus: paymentStatusOf(totalPaise, { ...row, paidCashPaise: 0 }, isOver(status)),
  }
}
const isPaymentLate = (row: StayRow) => inCare.includes(stayStatus(row)) && stayBill({ ...row, lines: row.lines.filter(({ kind }) => kind === 'night') }, addDays(today(), -LATE_DAYS)).duePaise > 0

export const lacksUpdate = (row: Pick<StayRow, 'order' | 'checkedInAt' | 'updates'>, hour: number, now = new Date()) =>
  ['checked_in', 'in_care', 'emergency'].includes(row.order.status) && isUpdateMissing(row.checkedInAt, row.updates.map(({ day }) => dayOf(day)!), hour, now)

type Reader = 'customer' | 'partner' | 'admin'

function stayDto(row: StayRow, reader: Reader, review: StayDto['review'], trial: PetTrial | undefined, settings: PetCareSettings): StayDto {
  const status = stayStatus(row)
  const bill = stayBill(row)
  const { provider, space, pet } = row
  const isOwner = reader === 'customer'
  // The partner has the phone numbers while there is work for them.
  const hidesPhones = reader === 'partner' && !['accepted', 'confirmed', ...inCare].includes(status)
  const canCancel = nextStayStates('customer', status).includes('cancelled')
  return {
    id: row.orderId,
    kind: row.kind as StayDto['kind'],
    status,
    pet: { ...petCard(pet), temperament: pet.temperament as StayDto['pet']['temperament'], behaviourNote: pet.behaviourNote },
    provider: {
      id: provider.id, name: provider.name, phone: provider.phone, image: provider.image, addressLine: provider.addressLine, area: provider.area,
      city: provider.city, location: { latitude: provider.latitude, longitude: provider.longitude },
    },
    isTrial: row.isTrial,
    trial: trial ? ({ result: trial.result, energy: trial.energy, note: trial.note } as StayDto['trial']) : null,
    pack: row.pack ? { id: row.pack.orderId, name: row.pack.name } : null,
    space: { id: space.id, name: space.name, opensAt: space.opensAt, closesAt: space.closesAt, lateFeePaise: row.lateFeePaise },
    firstDay: dayOf(row.firstDay)!,
    lastDay: dayOf(row.lastDay)!,
    foodPlan: row.foodPlan,
    medicine: readSealed(row.medicine),
    note: row.note,
    contacts: row.contacts.map(({ id, name, phone, isBackup, mayCollect }) => ({ id, name, phone: hidesPhones ? '' : phone, isBackup, mayCollect })),
    emergency: { vetName: row.vetName, vetPhone: row.vetPhone, limitPaise: row.vetLimitPaise },
    replyBy: status === 'requested' ? row.replyBy.toISOString() : null,
    payBy: status === 'accepted' ? (row.payBy?.toISOString() ?? null) : null,
    startCode: isOwner && status === 'confirmed' ? row.startCode : null,
    returnCode: isOwner && status === 'ready_for_pickup' && !row.returnedAt ? row.returnCode : null,
    handoverNote: row.handoverNote,
    handoverPhotos: row.handoverPhotos,
    updates: row.updates.map(({ id, day, note, photos, ate, createdAt }) => ({
      id, day: dayOf(day)!, note, photos, ate: ate as StayDto['updates'][number]['ate'], createdAt: createdAt.toISOString(),
    })),
    isPaymentLate: isPaymentLate(row),
    isUpdateMissing: lacksUpdate(row, reader === 'partner' ? settings.updateDueHour : settings.updateAlarmHour),
    returnedAt: row.returnedAt?.toISOString() ?? null,
    returnedTo: row.returnedTo,
    report: row.report,
    returnPhotos: row.returnPhotos,
    lines: row.lines.map(({ id, kind, name, amountPaise, status: answer, receipt }) => ({ id, kind, name, amountPaise, status: answer, receipt }) as StayLine),
    ...bill,
    paidPaise: row.paidOnlinePaise,
    canPayOnline: isOwner && bill.duePaise > 0,
    canCancel,
    cancelRefundPaise: canCancel
      ? stayRefund({ by: 'customer', paidPaise: paidFor(row), nightPaise: row.nightPaise, firstDay: dayOf(row.firstDay)!, day: today(), freeDays: settings.stayFreeCancelDays })
      : 0,
    refundPaise: row.refundPaise,
    cancelReason: row.cancelReason,
    review,
    customer: { name: row.customerName, phone: hidesPhones ? '' : row.customerPhone },
    createdAt: row.createdAt.toISOString(),
  }
}

export async function stayDtos(rows: StayRow[], reader: Reader): Promise<StayDto[]> {
  if (!rows.length) return []
  const daycare = rows.filter(({ kind }) => kind === 'daycare')
  const [settings, reviews, trials] = await Promise.all([
    getSettings(), db.petReview.findMany({ where: { orderId: { in: rows.map(({ orderId }) => orderId) } } }),
    daycare.length ? db.petTrial.findMany({ where: { petId: { in: daycare.map(({ petId }) => petId) } } }) : [],
  ])
  return rows.map((row) => {
    const review = reviews.find(({ orderId }) => orderId === row.orderId)
    const trial = row.kind === 'daycare' ? trials.find((one) => one.petId === row.petId && one.providerId === row.providerId) : undefined
    return stayDto(row, reader, review ? { rating: review.rating, comment: review.comment } : null, trial, settings)
  })
}
