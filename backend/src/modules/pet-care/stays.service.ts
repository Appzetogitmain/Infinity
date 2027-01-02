import { randomInt } from 'node:crypto'
import type { z } from 'zod'
import type { cancelForSchema } from '@contracts/pet-care/admin'
import type { CheckInStay, contactsSchema, NotTaken, readyStaySchema, RequestStay, ReturnStay, StayDto, StayExtra, StayState, StayUpdateInput, TrialInput } from '@contracts/pet-care/stays'
import { MAX_NIGHTS } from '@contracts/pet-care/stays'
import { vaccineNames } from '@contracts/pet-care'
import { db } from '@/config/database'
import { logger } from '@/config/logger'
import { recordAudit } from '@/core/audit/audit'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { lockWallet, postEntry } from '@/core/payments/wallet'
import type { Account, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { allow, mayRead } from './consents.service'
import { dateOf, dayOf, momentOf, plusMinutes, today } from './days'
import { stepNotice, tellCustomer } from './notices'
import * as packs from './packs.service'
import { holdsSpace, inCare, nextStayStates, stayFlow as flow, type Actor } from './pet-care.flow'
import * as pets from './pets.service'
import { visible } from './providers.service'
import { closeStay, tellStay } from './push'
import { getSettings } from './settings.service'
import { checkDays, fits, freeIn, missingFor } from './spaces.service'
import { freeFrom, lateCharge, nightsOf, stayRefund } from './stays.rules'
import { lacksUpdate, paidFor, stayBill, stayDtos, stayParts, stayStatus, type StayRow } from './stays.view'

/** A stay from the request to the pet being home again. */

const module = 'pet-care'
const HOUR = 60
/** Follow-up questions after the stay. */
const SHARE_DAYS = 30
/** After so many wrong codes the owner gets a new one, so nobody can try them all. */
const CODE_TRIES = 5
/** The owner does not confirm the return: the stay completes by itself. */
const CONFIRM_HOURS = 24
type Tx = Prisma.TransactionClient
const newCode = () => String(randomInt(10_000)).padStart(4, '0')
const earlier = (a: Date, b: Date) => (a < b ? a : b)

/* ---------- Finding one ---------- */

type Whose = { customerId: string } | { providerId: string } | null
const mine = (whose: Whose): Prisma.PetStayWhereInput =>
  !whose ? {} : 'customerId' in whose ? { order: { customerId: whose.customerId } } : { providerId: whose.providerId }
const readerOf = (whose: Whose) => (!whose ? 'admin' : 'customerId' in whose ? 'customer' : 'partner')

/** Someone else's stay is "not found". */
async function find(id: string, whose: Whose) {
  const row = await db.petStay.findFirst({ where: { orderId: id, ...mine(whose) }, include: stayParts })
  if (!row) throw ApiError.notFound('Stay')
  return row
}
const read = async (id: string, whose: Whose) => (await stayDtos([await find(id, whose)], readerOf(whose)))[0]!
export const getStay = (customerId: string, id: string) => read(id, { customerId })
export const getForPartner = (providerId: string, id: string) => read(id, { providerId })

const many = async (whose: Whose, status?: StayState) => {
  const base = mine(whose)
  const where = status ? { ...base, order: { ...(base.order as object), status } } : base
  return stayDtos(await db.petStay.findMany({ where, include: stayParts, orderBy: { createdAt: 'desc' }, take: 300 }), readerOf(whose))
}
export const listStays = (customerId: string) => many({ customerId })
export const listForPartner = (providerId: string, status?: StayState) => many({ providerId }, status)
export const listForAdmin = (status?: StayState) => many(null, status)

/** Pets in care whose update of today is due. */
export async function withoutUpdate(hour: number, providerId?: string) {
  const rows = await db.petStay.findMany({
    where: { ...(providerId ? { providerId } : {}), order: { status: { in: ['checked_in', 'in_care', 'emergency'] } } }, include: stayParts, take: 1000,
  })
  return rows.filter((row) => lacksUpdate(row, hour))
}
export const missingForAdmin = async () => stayDtos(await withoutUpdate((await getSettings()).updateAlarmHour), 'admin')

/* ---------- Asking for a stay ---------- */

const contactRows = (orderId: string, contacts: z.infer<typeof contactsSchema>) => contacts.map((contact) => ({ ...contact, orderId }))

export async function request(customer: Account, providerId: string, input: RequestStay, idempotencyKey: string): Promise<StayDto> {
  const customerId = customer.id
  const before = await db.order.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey } } })
  if (before) return getStay(customerId, before.id)

  const { firstDay, lastDay, contacts, emergency } = input
  const days = { firstDay, lastDay }
  checkDays(days)
  const nights = nightsOf(firstDay, lastDay)
  if (nights > MAX_NIGHTS) throw ApiError.validation({ lastDay: `A stay is at most ${MAX_NIGHTS} nights.` })
  const [pet, provider, space, settings] = await Promise.all([
    pets.get(customerId, input.petId),
    db.petProvider.findFirst({ where: { AND: [{ id: providerId }, visible()] } }),
    db.petSpace.findFirst({ where: { id: input.spaceId, providerId, isActive: true } }),
    getSettings(),
  ])
  if (!provider || !space) throw ApiError.notFound('Space')
  const isDaycare = space.kind === 'daycare'
  if (isDaycare !== (firstDay === lastDay)) throw ApiError.validation({ lastDay: isDaycare ? 'Daycare is booked day by day.' : 'The pickup is after the first day.' })
  if (!provider.isAccepting) throw ApiError.conflict('This partner takes no new stays right now.', 'NOT_ACCEPTING')
  if (!fits(space, pet)) throw ApiError.validation({ petId: `This space is not for ${pet.name}. Choose another one.` })
  const missing = await missingFor(pet.id, space, pet.species, days)
  if (missing.length) {
    throw ApiError.validation({ petId: `${pet.name} needs a vaccination that is valid ${isDaycare ? 'on this day' : 'until the last night'}: ${missing.map((one) => vaccineNames[one]).join(', ')}.` })
  }
  if (input.packId && !isDaycare) throw ApiError.validation({ packId: 'A pack is only for daycare.' })
  const totalPaise = input.packId ? 0 : nights * space.pricePaise
  if (totalPaise !== input.expectedTotalPaise) throw ApiError.conflict('The price has changed. Please check it again.', 'PRICE_CHANGED')

  const order = await createOrder({
    module, flow, customerId, totalPaise, idempotencyKey,
    alsoSave: async (tx, { id }) => {
      // One stay of a pet at a time, so it cannot be asked for in two places at the same moment.
      await tx.$queryRaw`SELECT id FROM pet_profiles WHERE id = ${pet.id}::uuid FOR UPDATE`
      await mustBeFree(tx, pet, days)
      // One stay of a provider at a time, so the last place is sold once.
      await tx.$queryRaw`SELECT id FROM pet_providers WHERE id = ${providerId}::uuid FOR UPDATE`
      if ((await freeIn(tx, space, days)) < 1) throw ApiError.conflict('This space is no longer free on these days. Please choose another one.', 'NOT_FREE')
      const isTrial = isDaycare && (await needsTrial(tx, providerId, pet.id))
      if (input.packId) await packs.reserveDay(tx, input.packId, { customerId, petId: pet.id, spaceId: space.id, day: firstDay })
      await tx.petStay.create({
        data: {
          orderId: id, kind: space.kind, isTrial, packId: input.packId, petId: pet.id, providerId, spaceId: space.id, customerName: customer.name, customerPhone: customer.phone,
          firstDay: dateOf(firstDay)!, lastDay: dateOf(lastDay)!, nightPaise: space.pricePaise, lateFeePaise: space.lateFeePaise,
          foodPlan: input.foodPlan, medicine: pets.sealed(input.medicine), note: input.note,
          vetName: emergency.vetName, vetPhone: emergency.vetPhone, vetLimitPaise: emergency.limitPaise,
          replyBy: earlier(plusMinutes(new Date(), settings.stayReplyHours * HOUR), momentOf(firstDay, space.opensAt)),
          commissionBps: provider.commissionBps, startCode: newCode(), returnCode: newCode(),
        },
      })
      await tx.petStayLine.create({ data: { orderId: id, kind: 'night', name: input.packId ? '1 day of the pack' : isDaycare ? '1 day' : nights === 1 ? '1 night' : `${nights} nights`, amountPaise: totalPaise } })
      await tx.petStayContact.createMany({ data: contactRows(id, contacts) })
      if (input.shareHealth) await allow(tx, pet.id, providerId, plusMinutes(momentOf(lastDay, '24:00'), SHARE_DAYS * 24 * HOUR))
    },
  })
  void tellStay(order.id)
  return getStay(customerId, order.id)
}

/** A pet is in one place at a time. The day it is picked up is free again, so one stay can follow another. */
async function mustBeFree(tx: Tx, pet: { id: string; name: string }, { firstDay, lastDay }: { firstDay: string; lastDay: string }) {
  const until = freeFrom(firstDay, lastDay)
  const others = await tx.petStay.findMany({
    where: { petId: pet.id, returnedAt: null, firstDay: { lt: dateOf(until)! }, lastDay: { gte: dateOf(firstDay)! }, order: { status: { in: [...holdsSpace] } } },
    select: { firstDay: true, lastDay: true },
  })
  if (others.some((other) => freeFrom(dayOf(other.firstDay)!, dayOf(other.lastDay)!) > firstDay)) {
    throw ApiError.conflict(`${pet.name} already has a stay on these days. Cancel that one first, or choose other days.`, 'PET_BUSY')
  }
}

/** The first day in a daycare is a trial. Until it is passed there is no second one. */
async function needsTrial(tx: Tx, providerId: string, petId: string) {
  const trial = await tx.petTrial.findFirst({ where: { providerId, petId } })
  if (trial?.result === 'failed') throw ApiError.conflict('After the trial day this daycare could not take your pet. Please choose another one.', 'TRIAL_FAILED')
  if (trial) return false
  if (await tx.petStay.count({ where: { providerId, petId, kind: 'daycare', order: { status: { in: [...holdsSpace] } } } })) {
    throw ApiError.conflict('The first day here is a trial. You can book more days once it is passed.', 'TRIAL_FIRST')
  }
  return true
}

/** Who may be called and who may collect. It can change until the pet is given back. */
export async function saveContacts(customerId: string, id: string, contacts: z.infer<typeof contactsSchema>) {
  await find(id, { customerId })
  await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    if (row.returnedAt || ['completed', 'declined', 'cancelled'].includes(stayStatus(row))) throw ApiError.conflict('This stay is over.', 'TOO_LATE')
    await tx.petStayContact.deleteMany({ where: { orderId: id } })
    await tx.petStayContact.createMany({ data: contactRows(id, contacts) })
  })
  return getStay(customerId, id)
}

/* ---------- Changing the status ---------- */

/** A payment, an extra and a cancellation at the same moment wait for each other. */
async function lock(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT order_id FROM pet_stays WHERE order_id = ${id}::uuid FOR UPDATE`
  return tx.petStay.findUniqueOrThrow({ where: { orderId: id }, include: stayParts })
}

async function savePaymentStatus(tx: Tx, id: string) {
  const row = await tx.petStay.findUniqueOrThrow({ where: { orderId: id }, include: stayParts })
  const { duePaise, paymentStatus } = stayBill(row)
  await tx.petStay.update({ where: { orderId: id }, data: { paymentStatus } })
  return { duePaise, payBy: row.payBy }
}

type Move = { id: string; to: StayState; actor: Actor; actorId?: string; reason?: string; save?: (tx: Tx, row: StayRow) => Promise<Prisma.PetStayUncheckedUpdateInput>; isOwnersFault?: boolean }

/** Changes the status when this person may do so, together with what belongs to it. */
async function move({ id, to, actor, actorId, reason, save, isOwnersFault = false }: Move) {
  const notice = stepNotice('stay', { id, to, actor })
  await changeOrderStatus({
    module, flow, id, to, ...(actorId ? { actorId } : {}), ...(reason ? { reason } : {}),
    alsoSave: async (tx, before) => {
      if (!nextStayStates(actor, before.status as StayState).includes(to)) throw ApiError.conflict('This cannot be done now.', 'INVALID_TRANSITION')
      // First the wallet, as a payment out of it does. Otherwise the two could wait for each other.
      await lockWallet(tx, before.customerId)
      const data = (await save?.(tx, await lock(tx, id))) ?? {}
      const refundPaise = (data.refundPaise as number | undefined) ?? 0
      if (refundPaise) await postEntry(tx, { accountId: before.customerId, amountPaise: refundPaise, kind: 'refund', reference: `pet-refund:${id}` })
      const { packId } = await tx.petStay.update({ where: { orderId: id }, data })
      if (packId && (to === 'declined' || (to === 'cancelled' && actor === 'partner' && !isOwnersFault))) await packs.giveTime(tx, packId)
      const { duePaise, payBy } = await savePaymentStatus(tx, id)
      notice.saved(before, { payBy, isDue: duePaise > 0, isRefunded: refundPaise > 0 })
    },
  })
  notice.send()
}
/** Someone else did it at this very moment. */
const ignoreConflict = (error: unknown) => {
  if (!(error instanceof ApiError)) throw error
}

type Cancel = { by: 'customer' | 'partner' | 'admin'; actorId: string; reason: string; keepFee?: boolean }
async function cancel(id: string, { by, actorId, reason, keepFee }: Cancel) {
  const { stayFreeCancelDays: freeDays } = await getSettings()
  await move({
    id, to: 'cancelled', actor: by, actorId, reason,
    save: async (tx, row) => {
      // Counts on the record of a partner who had said yes. `status` is already the new one here, `payBy` was set by accepting.
      if (by === 'partner' && row.payBy) await tx.petProvider.update({ where: { id: row.providerId }, data: { stayCancels: { increment: 1 } } })
      return {
        cancelReason: reason,
        refundPaise: stayRefund({ by, paidPaise: paidFor(row), nightPaise: row.nightPaise, firstDay: dayOf(row.firstDay)!, day: today(), freeDays, keepFee }),
      }
    },
  })
  void closeStay(id)
}

export async function cancelOwn(customerId: string, id: string, reason: string) {
  await find(id, { customerId })
  await cancel(id, { by: 'customer', actorId: customerId, reason })
  return getStay(customerId, id)
}

export async function cancelForAdmin(staffId: string, id: string, { reason, keepFee }: z.infer<typeof cancelForSchema>) {
  await find(id, null)
  await cancel(id, { by: 'admin', actorId: staffId, reason, keepFee })
  await recordAudit(staffId, 'pet-care.stay.cancel', 'order', id, { reason, keepFee })
  return read(id, null)
}

export async function cancelForPartner(actorId: string, providerId: string, id: string, reason: string) {
  await find(id, { providerId })
  await cancel(id, { by: 'partner', actorId, reason })
  return getForPartner(providerId, id)
}

/* ---------- Paying ---------- */

export const isStay = async (tx: Tx, id: string) => (await tx.petStay.count({ where: { orderId: id } })) > 0

export async function stayDue(tx: Tx, id: string) {
  const { duePaise } = stayBill(await tx.petStay.findUniqueOrThrow({ where: { orderId: id }, include: stayParts }))
  if (!duePaise) throw ApiError.conflict('There is nothing to pay for this stay now.', 'NOTHING_TO_PAY')
  return duePaise
}

/** False when the bill changed meanwhile: the money then goes to the balance of the customer. */
export async function onStayPaid(tx: Tx, id: string, amountPaise: number) {
  const row = await lock(tx, id)
  if (stayBill(row).duePaise !== amountPaise) return false
  await tx.petStay.update({ where: { orderId: id }, data: { paidOnlinePaise: { increment: amountPaise } } })
  await savePaymentStatus(tx, id)
  // The payment is saved a moment later. If the server stops before that, the job for time limits does this.
  if (stayStatus(row) === 'accepted') setTimeout(() => void settlePaid(id).catch((error: unknown) => logger.error({ error }, 'A paid stay waits for the worker')), 500)
  return true
}

/** The first payment confirms the stay. */
export async function settlePaid(id: string) {
  const row = await db.petStay.findUnique({ where: { orderId: id }, include: stayParts })
  if (!row || stayStatus(row) !== 'accepted' || stayBill(row).duePaise) return
  await move({ id, to: 'confirmed', actor: 'system' }).catch(ignoreConflict)
}

/** The owner answers a vet bill above the limit, or an extra. Until then it does not count. */
export async function answerExtra(customerId: string, id: string, lineId: string, approve: boolean) {
  await find(id, { customerId })
  await db.$transaction(async (tx) => {
    if (!inCare.includes(stayStatus(await lock(tx, id)))) throw ApiError.conflict('The stay has ended. This can no longer be answered.', 'TOO_LATE')
    const { count } = await tx.petStayLine.updateMany({
      where: { id: lineId, orderId: id, status: 'proposed' }, data: { status: approve ? 'approved' : 'rejected', answeredAt: new Date() },
    })
    if (!count) throw ApiError.conflict('This was already answered.', 'ALREADY_ANSWERED')
    await savePaymentStatus(tx, id)
  })
  return getStay(customerId, id)
}

/* ---------- The partner ---------- */

export async function accept(actorId: string, providerId: string, id: string) {
  const { replyBy, firstDay, space } = await find(id, { providerId })
  if (replyBy < new Date()) throw ApiError.conflict('The time to answer is over.', 'TOO_LATE')
  if (!(await db.petProvider.count({ where: { AND: [{ id: providerId }, visible()] } }))) {
    throw ApiError.conflict('You can take stays again once our team has approved you.', 'NOT_APPROVED')
  }
  const { stayPayHours } = await getSettings()
  const payBy = earlier(plusMinutes(new Date(), stayPayHours * HOUR), momentOf(dayOf(firstDay)!, space.closesAt))
  await move({ id, to: 'accepted', actor: 'partner', actorId, save: async () => ({ payBy }) })
  // Nothing to pay: a day of a pack is confirmed at once.
  await settlePaid(id)
  void closeStay(id)
  return getForPartner(providerId, id)
}

export async function decline(actorId: string, providerId: string, id: string, reason: string) {
  await find(id, { providerId })
  await move({ id, to: 'declined', actor: 'partner', actorId, reason, save: async () => ({ cancelReason: reason }) })
  void closeStay(id)
  return getForPartner(providerId, id)
}

const codes = { start: ['startCode', 'startCodeAttempts'], return: ['returnCode', 'returnCodeAttempts'] } as const

async function checkCode(row: StayRow, which: keyof typeof codes, given: string) {
  const [code, attempts] = codes[which]
  const wrong = await db.$transaction(async (tx) => {
    const now = await lock(tx, row.orderId)
    if (now[code] === given) return ''
    const isNew = now[attempts] + 1 >= CODE_TRIES
    await tx.petStay.update({ where: { orderId: row.orderId }, data: isNew ? { [code]: newCode(), [attempts]: 0 } : { [attempts]: { increment: 1 } } })
    return isNew ? 'Too many wrong codes. The owner now sees a new one.' : 'This code is wrong. Ask the owner to read it again.'
  })
  if (wrong) throw ApiError.validation({ code: wrong })
}
const mustBe = (row: StayRow, ...allowed: StayState[]) => {
  if (!allowed.includes(stayStatus(row))) throw ApiError.conflict('This cannot be done now.', 'INVALID_TRANSITION')
}

/** The pet arrives. The vaccination is looked at again: a record may have been changed since the request. */
export async function checkIn(actorId: string, providerId: string, id: string, { code, handoverNote, photos }: CheckInStay) {
  const row = await find(id, { providerId })
  mustBe(row, 'confirmed')
  if (dayOf(row.firstDay)! > today()) throw ApiError.conflict('This stay has not started yet.', 'TOO_EARLY')
  // The partner may have changed the result since the day was booked.
  if (row.kind === 'daycare' && !row.isTrial && !(await db.petTrial.count({ where: { providerId, petId: row.petId, result: 'passed' } }))) {
    throw ApiError.conflict('This pet has not passed the trial here, so it cannot join a group.', 'NO_TRIAL')
  }
  const missing = await missingFor(row.petId, row.space, row.pet.species as StayDto['pet']['species'], { firstDay: dayOf(row.firstDay)!, lastDay: dayOf(row.lastDay)! })
  if (missing.length) {
    throw ApiError.conflict(`These vaccinations are not valid long enough: ${missing.map((one) => vaccineNames[one]).join(', ')}.`, 'NOT_VACCINATED')
  }
  await checkCode(row, 'start', code)
  await move({
    id, to: 'checked_in', actor: 'partner', actorId,
    save: async (tx) => {
      // The only moment a day of a pack is used.
      if (row.packId) await packs.useUnit(tx, row.packId, { kind: 'used', note: dayOf(row.firstDay)!, reference: `stay:${id}` })
      return { checkedInAt: new Date(), handoverNote, handoverPhotos: photos }
    },
  })
  if (row.packId) await packs.finishUsed(row.packId)
  return getForPartner(providerId, id)
}

/** The owner did not come, or the pet cannot be taken safely. As for a late cancel, the owner loses one night. */
export async function notTaken(actorId: string, providerId: string, id: string, { why, note }: NotTaken) {
  const row = await find(id, { providerId })
  mustBe(row, 'confirmed')
  const from = momentOf(dayOf(row.firstDay)!, why === 'no_show' ? row.space.closesAt : row.space.opensAt)
  if (from > new Date()) throw ApiError.conflict('It is too early for this.', 'TOO_EARLY')
  const reason = `${why === 'no_show' ? 'The owner did not come' : 'The pet could not be taken safely'}: ${note}`
  await move({
    id, to: 'cancelled', actor: 'partner', actorId, reason, isOwnersFault: true,
    save: async (_tx, { paidOnlinePaise, refundPaise, nightPaise }) => ({ cancelReason: reason, refundPaise: Math.max(0, paidOnlinePaise - refundPaise - nightPaise) }),
  })
  return getForPartner(providerId, id)
}

/** The first thing done for the pet after the check-in starts the care. */
async function startCare(actorId: string, row: StayRow) {
  if (stayStatus(row) === 'checked_in') await move({ id: row.orderId, to: 'in_care', actor: 'partner', actorId }).catch(ignoreConflict)
}

const MAX_UPDATES = 500
export async function addUpdate(actorId: string, providerId: string, id: string, input: StayUpdateInput) {
  const row = await find(id, { providerId })
  mustBe(row, 'checked_in', 'in_care', 'emergency')
  if (row.updates.length >= MAX_UPDATES) throw ApiError.conflict('This stay has too many updates.', 'TOO_MANY_UPDATES')
  await startCare(actorId, row)
  await db.petStayUpdate.create({ data: { ...input, orderId: id, day: dateOf(today())! } })
  // Once a day is enough: a sitter of many pets writes all day.
  if (!row.updates.some(({ day }) => dayOf(day) === today())) tellCustomer(row.order.customerId, id, 'There is news about your pet', 'Open the app to see it.')
  return getForPartner(providerId, id)
}

/** How the pet was with the others on its first day. The partner can correct it on a later day. */
export async function saveTrial(actorId: string, providerId: string, id: string, { result, energy, note }: TrialInput) {
  const row = await find(id, { providerId })
  mustBe(row, 'checked_in', 'in_care', 'emergency')
  if (row.kind !== 'daycare') throw ApiError.conflict('Only daycare has a trial.', 'NO_DAYCARE')
  await startCare(actorId, row)
  const { petId } = row
  await db.petTrial.upsert({
    where: { providerId_petId: { providerId, petId } }, create: { providerId, petId, orderId: id, result, energy, note }, update: { orderId: id, result, energy, note },
  })
  return getForPartner(providerId, id)
}

/** Our team sees it at once, as an incident. The partner has the vet, the limit and the phone numbers in the stay. */
export async function emergency(actorId: string, providerId: string, id: string, note: string) {
  const row = await find(id, { providerId })
  mustBe(row, 'checked_in', 'in_care')
  await startCare(actorId, row)
  await move({
    id, to: 'emergency', actor: 'partner', actorId, reason: note,
    save: async (tx) => {
      await tx.petIncident.create({ data: { orderId: id, providerId, accountId: actorId, kind: 'injury', note } })
      return {}
    },
  })
  return getForPartner(providerId, id)
}

export async function emergencyOver(actorId: string, providerId: string, id: string) {
  mustBe(await find(id, { providerId }), 'emergency')
  await move({ id, to: 'in_care', actor: 'partner', actorId })
  return getForPartner(providerId, id)
}

/** A vet bill counts at once up to the limit of the owner. Everything else waits for the owner. */
export async function addExtra(providerId: string, id: string, { kind, name, amountPaise, receipt }: StayExtra) {
  const { order } = await find(id, { providerId })
  let isAgreed = false
  await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    mustBe(row, ...inCare)
    if (row.returnedAt) throw ApiError.conflict('The pet is home already.', 'TOO_LATE')
    if (row.lines.length >= 60) throw ApiError.conflict('This bill has too many lines.', 'TOO_MANY_LINES')
    const spent = row.lines.reduce((sum, line) => sum + (line.kind === 'vet' && line.status === 'approved' ? line.amountPaise : 0), 0)
    isAgreed = kind === 'vet' && spent + amountPaise <= row.vetLimitPaise
    await tx.petStayLine.create({ data: { orderId: id, kind, name, amountPaise, receipt, status: isAgreed ? 'approved' : 'proposed' } })
    await savePaymentStatus(tx, id)
  })
  if (isAgreed) tellCustomer(order.customerId, id, 'There is a new bill for your stay', 'Open the app to see it.')
  else tellCustomer(order.customerId, id, 'Please answer about an extra', 'It is charged only if you agree in the app.')
  return getForPartner(providerId, id)
}

export async function ready(actorId: string, providerId: string, id: string, { report, photos }: z.infer<typeof readyStaySchema>) {
  const row = await find(id, { providerId })
  mustBe(row, 'checked_in', 'in_care', 'emergency')
  if (row.isTrial && !(await db.petTrial.count({ where: { providerId, petId: row.petId } }))) throw ApiError.conflict('Write the result of the trial first.', 'TRIAL_OPEN')
  await startCare(actorId, row)
  await move({ id, to: 'ready_for_pickup', actor: 'partner', actorId, save: async () => ({ report, returnPhotos: photos }) })
  return getForPartner(providerId, id)
}

/** The pet leaves only with the owner or a person on the owner's list, and with the code of the owner. */
export async function giveBack(actorId: string, providerId: string, id: string, { code, contactId }: ReturnStay) {
  const found = await find(id, { providerId })
  mustBe(found, 'ready_for_pickup')
  await checkCode(found, 'return', code)
  const { pickupGraceMinutes: graceMinutes } = await getSettings()
  await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    if (row.returnedAt) throw ApiError.conflict('The pet is home already.', 'TOO_LATE')
    const person = contactId === null ? row.customerName : row.contacts.find((one) => one.id === contactId && one.mayCollect)?.name
    if (person === undefined) throw ApiError.validation({ contactId: 'This person may not collect the pet. Call the owner.' })
    const now = new Date()
    const late = lateCharge({ lastDay: dayOf(row.lastDay)!, closesAt: row.space.closesAt, graceMinutes, lateFeePaise: row.lateFeePaise, nightPaise: row.nightPaise, now })
    if (late) await tx.petStayLine.create({ data: { orderId: id, kind: 'late', ...late } })
    await tx.petStay.update({ where: { orderId: id }, data: { returnedAt: now, returnedTo: person || 'Owner' } })
    await savePaymentStatus(tx, id)
  })
  await recordAudit(actorId, 'pet-care.stay.return', 'order', id, { contactId })
  tellCustomer(found.order.customerId, id, 'Your pet was picked up', 'Please confirm in the app that it is back with you.')
  return getForPartner(providerId, id)
}

/** What the owner did not approve is not charged. */
const close = async (tx: Tx, { orderId }: StayRow) => {
  await tx.petStayLine.updateMany({ where: { orderId, status: 'proposed' }, data: { status: 'rejected' } })
  return {}
}

/** The owner has the pet back. */
export async function confirmReturn(customerId: string, id: string) {
  const row = await find(id, { customerId })
  if (!row.returnedAt) throw ApiError.conflict('The partner has not given your pet back yet.', 'NOT_RETURNED')
  await move({ id, to: 'completed', actor: 'customer', actorId: customerId, save: close })
  return getStay(customerId, id)
}

/** Our team ends a stay when the code cannot be used. The pet is with its owner then. */
export async function endForAdmin(staffId: string, id: string, note: string) {
  const row = await find(id, null)
  mustBe(row, 'checked_in', 'in_care', 'emergency', 'ready_for_pickup')
  if (stayStatus(row) === 'checked_in') await move({ id, to: 'in_care', actor: 'admin', actorId: staffId, reason: note })
  if (stayStatus(row) !== 'ready_for_pickup') await move({ id, to: 'ready_for_pickup', actor: 'admin', actorId: staffId, reason: note })
  await move({
    id, to: 'completed', actor: 'admin', actorId: staffId, reason: note,
    save: async (tx, stay) => ({ ...(await close(tx, stay)), ...(stay.returnedAt ? {} : { returnedAt: new Date(), returnedTo: 'Ended by our team' }) }),
  })
  await recordAudit(staffId, 'pet-care.stay.end', 'order', id, { note })
  return read(id, null)
}

/** The records of the pet, only with the owner's consent and only while there is work on it. Each look is written down. */
export async function healthForPartner(actorId: string, providerId: string, id: string) {
  const row = await find(id, { providerId })
  if (!nextStayStates('partner', stayStatus(row)).length || !(await mayRead(row.petId, providerId))) {
    throw new ApiError(403, 'The owner has not shared the health records with you.', 'NO_CONSENT')
  }
  await recordAudit(actorId, 'pet-care.health.read', 'pet_profile', row.petId, { orderId: id, providerId })
  return pets.healthOf(row.petId)
}

/* ---------- Time limits ---------- */

/** Runs in the worker: requests without an answer, accepted stays that were not paid, and returns nobody confirmed. */
export async function keepStayLimits() {
  const now = new Date()
  const late = (where: Prisma.PetStayWhereInput) => db.petStay.findMany({ where, select: { orderId: true }, take: 100 })

  const unanswered = 'The partner did not answer in time.'
  for (const { orderId } of await late({ replyBy: { lte: now }, order: { status: 'requested' } })) {
    await move({ id: orderId, to: 'declined', actor: 'system', reason: unanswered, save: async () => ({ cancelReason: unanswered }) }).catch(ignoreConflict)
  }

  // Paid, but the server stopped before it was confirmed.
  for (const { orderId } of await late({ OR: [{ paidOnlinePaise: { gt: 0 } }, { packId: { not: null } }], order: { status: 'accepted' } })) await settlePaid(orderId)
  const unpaid = 'It was not paid in time.'
  for (const { orderId } of await late({ payBy: { lte: now }, paidOnlinePaise: 0, packId: null, order: { status: 'accepted' } })) {
    await move({
      id: orderId, to: 'cancelled', actor: 'system', reason: unpaid,
      save: async (_tx, { paidOnlinePaise }) => {
        if (paidOnlinePaise) throw ApiError.conflict('It was just paid.', 'JUST_PAID')
        return { cancelReason: unpaid }
      },
    }).catch(ignoreConflict)
  }

  for (const { orderId } of await late({ returnedAt: { lte: plusMinutes(now, -CONFIRM_HOURS * HOUR) }, order: { status: 'ready_for_pickup' } })) {
    await move({ id: orderId, to: 'completed', actor: 'system', reason: 'The owner did not answer for 24 hours.', save: close }).catch(ignoreConflict)
  }
}
