import type { ProposeSitter, SitterChoice, SittingOffer } from '@contracts/pet-care/sitting'
import { db } from '@/config/database'
import { boxAround, metersBetween } from '@/core/location/geo'
import type { PetSittingVisit, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { plusMinutes } from './days'
import { tellCustomer } from './notices'
import { visible } from './providers.service'
import { getSettings } from './settings.service'
import { ensureFree, freeAmong } from './sitting.offers'
import { closeReplacement, tellReplacement } from './sitting.push'
import { comingVisits, netTotal } from './sitting.rules'
import { find, findOwn, getForPartner, getSitting, lock, mustBe, newCode, stillMine } from './sitting.service'
import { areaOf, isGoingOn, roundKm, sitterCard, sittingStatus, type SittingRow } from './sitting.view'

/** The sitter cannot go on. Another one comes only when that sitter and then the owner said yes. */

const HOUR = 60
const active = ['confirmed', 'checked_in', 'in_care', 'emergency'] as const

/** Checked sitters who take these animals and are free for the rest of the visits. */
async function candidates(row: SittingRow, where: Prisma.PetProviderWhereInput) {
  const visits = comingVisits(row.visits)
  if (!visits.length) throw ApiError.conflict('No visit is left.', 'NO_VISITS')
  const animals = row.pets.map(({ pet }) => pet.species)
  const rows = await db.petProvider.findMany({ where: { AND: [visible(), { isAccepting: true, works: { has: 'sitting' } }, where] }, take: 300 })
  const others = rows.filter((one) => one.id !== row.providerId && one.ownerId !== row.provider.ownerId && animals.every((animal) => one.species.includes(animal)))
  const free = await freeAmong(others.map(({ id }) => id), visits)
  return others.filter(({ id }) => free.has(id)).map((one) => ({ one, meters: metersBetween(one, row) }))
}

/** With a phone number the one sitter who has it, else those who live near. */
export async function choices(providerId: string, id: string, phone: string): Promise<SitterChoice[]> {
  const row = await findOwn(id, providerId)
  mustBe(row, ...active)
  const found = await candidates(row, phone ? { phone } : boxAround(row, 100))
  return found
    .filter(({ one, meters }) => phone !== '' || meters <= one.homeRadiusKm * 1000)
    .sort((a, b) => a.meters - b.meters).slice(0, 20).map(({ one, meters }) => sitterCard(one, meters))
}

/** The owner and our team see it at once, also when no other sitter is known yet. */
export async function stop(providerId: string, id: string, reason: string) {
  const { order, stoppedAt } = await findOwn(id, providerId)
  await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    stillMine(row, providerId)
    mustBe(row, ...active)
    await tx.petSitting.update({ where: { orderId: id }, data: { stoppedAt: row.stoppedAt ?? new Date(), stopReason: reason } })
  })
  if (!stoppedAt) tellCustomer(order.customerId, id, 'Your sitter cannot go on', 'Open the app to see what happens now.')
  return getForPartner(providerId, id)
}

export async function propose(providerId: string, id: string, { sitterId, reason }: ProposeSitter) {
  const found = await findOwn(id, providerId)
  mustBe(found, ...active)
  if (!(await candidates(found, { id: sitterId })).length) throw ApiError.conflict('This sitter cannot take over. Please choose another one.', 'NOT_FREE')
  const { replyHours } = (await getSettings()).sitting
  const { made, before } = await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    mustBe(row, ...active)
    stillMine(row, providerId)
    // One at a time: a new proposal takes the place of the one before.
    await tx.petSittingReplacement.updateMany({ where: { orderId: id, status: { in: ['asked', 'agreed'] } }, data: { status: 'closed' } })
    await tx.petSitting.update({ where: { orderId: id }, data: { stoppedAt: row.stoppedAt ?? new Date(), stopReason: reason } })
    const made = await tx.petSittingReplacement.create({ data: { orderId: id, providerId: sitterId, endsAt: plusMinutes(new Date(), replyHours * HOUR) } })
    return { made, before: row.replacements.filter(({ status }) => status === 'asked') }
  })
  for (const one of before) void closeReplacement(one.id, one.providerId)
  void tellReplacement(made.id)
  if (!found.stoppedAt) tellCustomer(found.order.customerId, id, 'Your sitter cannot go on', 'Another sitter was asked. We tell you when they answer.')
  return getForPartner(providerId, id)
}

/* ---------- The proposed sitter ---------- */

const offerParts = { sitting: { include: { order: true, visits: { orderBy: { startsAt: 'asc' } }, pets: { include: { pet: true } } } } } satisfies Prisma.PetSittingReplacementInclude

/** Only days, area, animals, the number of tasks and the pay. Everything else comes when the owner has said yes. */
export async function offersFor(providerId: string): Promise<SittingOffer[]> {
  const [provider, rows] = await Promise.all([
    db.petProvider.findUniqueOrThrow({ where: { id: providerId } }),
    db.petSittingReplacement.findMany({ where: { providerId, status: { in: ['asked', 'agreed'] }, endsAt: { gt: new Date() } }, include: offerParts, orderBy: { createdAt: 'desc' }, take: 30 }),
  ])
  return rows.flatMap(({ id, status, endsAt, sitting }) => {
    const visits = comingVisits(sitting.visits)
    if (!visits.length || !isGoingOn(sittingStatus(sitting))) return []
    return [{
      id, status, kind: sitting.kind, visits: visits.map((visit) => ({ from: visit.startsAt.toISOString(), to: visit.endsAt.toISOString() })), area: areaOf(sitting.address),
      distanceKm: roundKm(metersBetween(provider, sitting)), pets: sitting.pets.map(({ pet: { species, breed, size, temperament } }) => ({ species, breed, size, temperament })),
      tasks: sitting.tasks.length, earnPaise: netTotal(visits.length * sitting.visitPaise, provider.commissionBps), endsAt: endsAt.toISOString(),
    } as SittingOffer]
  })
}

export async function answerOffer(providerId: string, id: string, accepts: boolean) {
  const offer = await db.petSittingReplacement.findFirst({ where: { id, providerId }, include: offerParts })
  if (!offer) throw ApiError.notFound('Offer')
  const visits = comingVisits(offer.sitting.visits)
  const gone = () => ApiError.conflict('This sitting is no longer free.', 'NOT_FREE')
  if (accepts) {
    if (!visits.length || !isGoingOn(sittingStatus(offer.sitting))) throw gone()
    if (!(await db.petProvider.count({ where: { AND: [{ id: providerId }, visible()] } }))) throw ApiError.conflict('You can take sittings again once our team has approved you.', 'NOT_APPROVED')
    if (!(await freeAmong([providerId], visits)).size) throw ApiError.conflict('You have another visit at one of these times.', 'NOT_TOGETHER')
  }
  const { replyHours } = (await getSettings()).sitting
  const now = new Date()
  const { count } = await db.petSittingReplacement.updateMany({
    where: { id, status: accepts ? 'asked' : { in: ['asked', 'agreed'] }, endsAt: { gt: now } }, data: accepts ? { status: 'agreed', endsAt: plusMinutes(now, replyHours * HOUR) } : { status: 'declined' },
  })
  if (!count) throw gone()
  void closeReplacement(id, providerId)
  if (accepts) tellCustomer(offer.sitting.order.customerId, offer.orderId, 'Is another sitter all right for you?', 'Please answer in the app. Nobody else comes without your yes.')
  else tellCustomer(offer.sitting.order.customerId, offer.orderId, 'The other sitter cannot come', 'Open the app to see what happens now.')
  return offersFor(providerId)
}

/* ---------- The owner ---------- */

/** With the yes the new sitter gets the address, the routine and the way in, and the one before loses them. */
export async function answerFor(customerId: string, id: string, replacementId: string, approve: boolean) {
  await find(id, { customerId })
  await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    const asked = row.replacements.find((one) => one.id === replacementId)
    if (!asked) throw ApiError.notFound('Sitter')
    if (!approve) {
      const { count } = await tx.petSittingReplacement.updateMany({ where: { id: replacementId, status: { in: ['asked', 'agreed'] } }, data: { status: 'refused' } })
      if (!count) throw ApiError.conflict('This was already answered.', 'ALREADY_ANSWERED')
      return
    }
    mustBe(row, ...active)
    if (asked.status !== 'agreed' || asked.endsAt <= new Date()) throw ApiError.conflict('This sitter can no longer take over.', 'NOT_FREE')
    if (row.visits.some(({ state }) => state === 'going_on')) throw ApiError.conflict('A visit is going on. Answer once it is finished.', 'VISIT_GOING_ON')
    const visits: PetSittingVisit[] = comingVisits(row.visits)
    if (!visits.length) throw ApiError.conflict('No visit is left.', 'NO_VISITS')
    const sitter = await tx.petProvider.findFirst({ where: { AND: [{ id: asked.providerId, works: { has: 'sitting' } }, visible()] } })
    if (!sitter) throw ApiError.conflict('This sitter can no longer take over.', 'NOT_FREE')
    await ensureFree(tx, sitter.id, visits)
    // The sitter may have said no at this very moment.
    const { count } = await tx.petSittingReplacement.updateMany({ where: { id: replacementId, status: 'agreed' }, data: { status: 'approved' } })
    if (!count) throw ApiError.conflict('This sitter can no longer take over.', 'NOT_FREE')
    await tx.petSittingVisit.updateMany({
      where: { id: { in: visits.map((visit) => visit.id) }, state: 'planned' },
      // What was said about the sitter before does not count for this one.
      data: { providerId: sitter.id, commissionBps: sitter.commissionBps, arrivalAskedAt: null, arrivalConfirmedAt: null, noEntryAt: null, noEntryNote: '' },
    })
    await tx.petSitting.update({
      where: { orderId: id },
      // The one before may have heard the code.
      data: { providerId: sitter.id, sitterIds: [...new Set([...row.sitterIds, sitter.id])], stoppedAt: null, stopReason: '', startCode: newCode(), startCodeAttempts: 0 },
    })
  })
  return getSitting(customerId, id)
}
