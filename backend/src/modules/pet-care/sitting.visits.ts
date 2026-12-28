import type { AccessSecret, FinishVisit, VisitCheckIn, VisitTasks } from '@contracts/pet-care/sitting'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { metersBetween } from '@/core/location/geo'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { plusMinutes } from './days'
import { tellCustomer } from './notices'
import { readSealed } from './pets.service'
import { getSettings } from './settings.service'
import { EARLY_MINUTES, NEAR_METERS } from './sitting.rules'
import { find, findOwn, getForPartner, getSitting, lock, move, mustBe, newCode, startCare, stillMine, type Tx } from './sitting.service'
import { needsCode, sittingStatus, ticksOf, type SittingRow } from './sitting.view'

/** One visit after the other: getting in, the tasks, the report, and the key. */

/** After so many wrong codes the owner gets a new one, so nobody can try them all. */
const CODE_TRIES = 5
/** With "confirmed" the first visit is still to come. */
const active = ['confirmed', 'checked_in', 'in_care', 'emergency'] as const

function visitOf(row: SittingRow, visitId: string, providerId?: string) {
  const visit = row.visits.find((one) => one.id === visitId && (!providerId || one.providerId === providerId))
  if (!visit) throw ApiError.notFound('Visit')
  return visit
}
type Visit = SittingRow['visits'][number]
function mustBeTime({ startsAt, endsAt, state }: Visit) {
  const now = new Date()
  if (state !== 'planned') throw ApiError.conflict('This visit was already begun or ended.', 'INVALID_TRANSITION')
  if (now < plusMinutes(startsAt, -EARLY_MINUTES)) throw ApiError.conflict(`You can check in from ${EARLY_MINUTES} minutes before the visit.`, 'TOO_EARLY')
  if (now >= endsAt) throw ApiError.conflict('The time of this visit is over.', 'OVER')
}

/** Counted under the lock, so tries at the same moment count too. */
async function checkCode(id: string, given: string | null) {
  if (given === null) throw ApiError.validation({ code: 'Enter the 4 digits the owner reads to you.' })
  const wrong = await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    if (row.startCode === given) return ''
    const isNew = row.startCodeAttempts + 1 >= CODE_TRIES
    await tx.petSitting.update({ where: { orderId: id }, data: isNew ? { startCode: newCode(), startCodeAttempts: 0 } : { startCodeAttempts: { increment: 1 } } })
    return isNew ? 'Too many wrong codes. The owner now sees a new one.' : 'This code is wrong. Ask the owner to read it again.'
  })
  if (wrong) throw ApiError.validation({ code: wrong })
}

/** The sitter is at the door: by the place of the phone, or because the owner says so. */
export async function checkIn(actorId: string, providerId: string, id: string, visitId: string, { location, code }: VisitCheckIn) {
  const row = await findOwn(id, providerId)
  mustBe(row, ...active)
  const visit = visitOf(row, visitId, providerId)
  mustBeTime(visit)
  let checkInMeters: number | null = null
  // Asked once, not at every try.
  const askOwner = async () => {
    await db.petSittingVisit.update({ where: { id: visitId }, data: { arrivalAskedAt: new Date() } })
    if (!visit.arrivalAskedAt) tellCustomer(row.order.customerId, id, 'Is your sitter at the door?', 'Please answer in the app, so the visit can begin.')
  }
  if (!visit.arrivalConfirmedAt) {
    if (!location) {
      await askOwner()
      throw ApiError.conflict('Your phone finds no location. Turn it on, or ask the owner to confirm in their app that you are there. Then try again.', 'NO_LOCATION')
    }
    checkInMeters = Math.round(metersBetween(row, location))
    if (checkInMeters > NEAR_METERS) {
      // The pin of the address or the phone can be wrong. The owner then says who is at the door.
      await askOwner()
      throw ApiError.conflict(`You are ${checkInMeters} m from the address. Check in at the door. If you are there, ask the owner to confirm it in their app, then try again.`, 'TOO_FAR')
    }
  }
  if (needsCode(row)) await checkCode(id, code)

  const begin = async (tx: Tx, now: SittingRow): Promise<Prisma.PetSittingUncheckedUpdateInput> => {
    stillMine(now, providerId)
    if (now.visits.some(({ state }) => state === 'going_on')) throw ApiError.conflict('Finish the other visit first.', 'VISIT_GOING_ON')
    const { count } = await tx.petSittingVisit.updateMany({
      where: { id: visitId, state: 'planned', providerId }, data: { state: 'going_on', checkedInAt: new Date(), checkInMeters, ...(location ?? {}) },
    })
    if (!count) throw ApiError.conflict('This visit was already begun or ended.', 'INVALID_TRANSITION')
    // Someone who comes can go on after all.
    return { stoppedAt: null, stopReason: '' }
  }
  if (sittingStatus(row) === 'confirmed') await move({ id, to: 'checked_in', actor: 'partner', actorId, save: begin })
  else {
    await db.$transaction(async (tx) => {
      const now = await lock(tx, id)
      mustBe(now, 'checked_in', 'in_care', 'emergency')
      await tx.petSitting.update({ where: { orderId: id }, data: await begin(tx, now) })
    })
  }
  tellCustomer(row.order.customerId, id, 'A visit has started', 'Your sitter has checked in.')
  return getForPartner(providerId, id)
}

/** The owner sees the sitter at the door, or hears it from someone at home. */
export async function confirmArrival(customerId: string, id: string, visitId: string) {
  const row = await find(id, { customerId })
  mustBe(row, ...active)
  mustBeTime(visitOf(row, visitId))
  const { count } = await db.petSittingVisit.updateMany({ where: { id: visitId, state: 'planned', providerId: row.providerId }, data: { arrivalConfirmedAt: new Date() } })
  if (!count) throw ApiError.conflict('This visit was already begun or ended.', 'INVALID_TRANSITION')
  return getSitting(customerId, id)
}

const goingOn = (visit: Visit) => {
  if (visit.state !== 'going_on') throw ApiError.conflict('This visit is not going on.', 'NOT_GOING_ON')
}
/** Kept as they are ticked, so nothing is lost when the app closes during a long visit. */
export async function saveTasks(providerId: string, id: string, visitId: string, { tasks }: VisitTasks) {
  const row = await findOwn(id, providerId)
  goingOn(visitOf(row, visitId, providerId))
  if (tasks.length !== row.tasks.length) throw ApiError.validation({ tasks: 'The task list has changed. Open the visit again.' })
  await db.petSittingVisit.updateMany({ where: { id: visitId, state: 'going_on' }, data: { tasks } })
  return getForPartner(providerId, id)
}

export async function finish(actorId: string, providerId: string, id: string, visitId: string, { note, photos }: FinishVisit) {
  await findOwn(id, providerId)
  await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    const visit = visitOf(row, visitId, providerId)
    goingOn(visit)
    const ticks = ticksOf(visit)
    const open = row.tasks.find((_, i) => !ticks[i]?.isDone && (ticks[i]?.reason ?? '').length < 3)
    if (open) throw ApiError.validation({ tasks: `Tick "${open}", or write why it was not done.` })
    await tx.petSittingVisit.update({ where: { id: visitId }, data: { state: 'done', note, photos, finishedAt: new Date() } })
  })
  const row = await findOwn(id, providerId)
  await startCare(actorId, row)
  tellCustomer(row.order.customerId, id, 'A visit is finished', 'Open the app to see how it went.')
  return getForPartner(providerId, id)
}

/** Our team sees it at once. The sitter has the numbers of the owner and the backup contact in the sitting. */
export async function cannotEnter(actorId: string, providerId: string, id: string, visitId: string, note: string) {
  const { order } = await findOwn(id, providerId)
  await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    mustBe(row, ...active)
    const visit = visitOf(row, visitId, providerId)
    mustBeTime(visit)
    await tx.petSittingVisit.update({ where: { id: visitId }, data: { noEntryAt: visit.noEntryAt ?? new Date(), noEntryNote: note } })
    if (!visit.noEntryAt) await tx.petIncident.create({ data: { orderId: id, providerId, accountId: actorId, kind: 'other', note: `The sitter cannot get into the home: ${note}` } })
  })
  tellCustomer(order.customerId, id, 'Please open the app now', 'Your sitter needs your help.')
  return getForPartner(providerId, id)
}

/** The only place where the way in can be read: by the sitter of this visit, near its time. Each look is written down first. */
export async function access(actorId: string, providerId: string, id: string, visitId: string): Promise<AccessSecret> {
  const row = await findOwn(id, providerId)
  mustBe(row, ...active)
  const { startsAt, endsAt, state } = visitOf(row, visitId, providerId)
  const { codeMinutesBefore } = (await getSettings()).sitting
  const now = new Date()
  if (now >= endsAt || !['planned', 'going_on'].includes(state)) throw ApiError.conflict('This visit is over. The way in is hidden again.', 'OVER')
  if (now < plusMinutes(startsAt, -codeMinutesBefore)) throw ApiError.conflict(`You see this from ${codeMinutesBefore} minutes before the visit.`, 'NOT_YET')
  await db.petSittingAccess.create({ data: { orderId: id, visitId, providerId, accountId: actorId } })
  await recordAudit(actorId, 'pet-care.sitting.access', 'pet_sitting', id, { visitId, providerId })
  return { method: row.accessMethod as AccessSecret['method'], secret: readSealed(row.accessSecret), until: endsAt.toISOString() }
}

/* ---------- The key ---------- */

const saveKeyOut = async (tx: Tx, orderId: string) =>
  tx.petSitting.update({ where: { orderId }, data: { isKeyOut: (await tx.petSittingKey.count({ where: { orderId, returnConfirmedAt: null } })) > 0 } })

/** The sitter writes down that they got the key, or gave it back. A sitter who was replaced can still give it back. */
export async function noteKey(actorId: string, providerId: string, id: string, step: 'received' | 'returned') {
  const { order } = await (step === 'received' ? findOwn(id, providerId) : find(id, { providerId }))
  await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    const open = row.keys.find((key) => key.providerId === providerId && !key.returnConfirmedAt)
    const now = new Date()
    if (step === 'received') {
      if (row.providerId !== providerId) throw ApiError.conflict('Another sitter has taken over this sitting.', 'REPLACED')
      mustBe(row, ...active)
      if (row.accessMethod !== 'key') throw ApiError.conflict('There is no key for this home.', 'NO_KEY')
      if (open) throw ApiError.conflict('You have the key already.', 'KEY_OUT')
      await tx.petSittingKey.create({ data: { orderId: id, providerId, receivedAt: now } })
    } else {
      if (!open || open.returnedAt) throw ApiError.conflict('You have no key to give back.', 'NO_KEY')
      await tx.petSittingKey.update({ where: { id: open.id }, data: { returnedAt: now } })
    }
    await saveKeyOut(tx, id)
  })
  await recordAudit(actorId, `pet-care.sitting.key-${step}`, 'pet_sitting', id, { providerId })
  tellCustomer(order.customerId, id, 'Please confirm a step of your sitting', 'Your sitter wrote something down. Open the app to check it.')
  return getForPartner(providerId, id)
}
/** The owner agrees with what the sitter wrote down. */
export async function confirmKey(customerId: string, id: string, { keyId, step }: { keyId: string; step: 'received' | 'returned' }) {
  await find(id, { customerId })
  await db.$transaction(async (tx) => {
    const key = (await lock(tx, id)).keys.find((one) => one.id === keyId)
    if (!key) throw ApiError.notFound('Key')
    if (step === 'returned' && !key.returnedAt) throw ApiError.conflict('The sitter has not given the key back yet.', 'KEY_OUT')
    const now = new Date()
    await tx.petSittingKey.update({
      where: { id: keyId }, data: { receivedConfirmedAt: key.receivedConfirmedAt ?? now, ...(step === 'returned' ? { returnConfirmedAt: key.returnConfirmedAt ?? now } : {}) },
    })
    await saveKeyOut(tx, id)
  })
  return getSitting(customerId, id)
}
