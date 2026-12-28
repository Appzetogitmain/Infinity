import { ASSESSMENT_MONTHS, openPlanStates, type AdminPlanDto, type PlanDto, type PlanState } from '@contracts/pet-care/training'
import { db } from '@/config/database'
import type { Prisma } from '@/generated/prisma/client'
import { dateOf, dayOf, today } from './days'
import { bookedOf, packDto, packParts } from './packs.service'
import { readSealed } from './pets.service'
import { visible } from './providers.service'
import { serviceDto, withPrices } from './services.service'
import { getSettings } from './settings.service'

/** What each side sees of a training plan. */

export const planParts = {
  pet: true, provider: true, skills: { orderBy: { position: 'asc' } }, homework: { orderBy: { createdAt: 'desc' } }, pack: { include: packParts },
} satisfies Prisma.PetTrainingPlanInclude
export type PlanRow = Prisma.PetTrainingPlanGetPayload<{ include: typeof planParts }>

type Stated = { status: string; pack: { paidOnlinePaise: number; order: { status: string } } | null }
/** Once it is accepted, its pack says how far it is. A plan that was not paid in time waits for an answer again. */
export function stateOf({ status, pack }: Stated): PlanState {
  if (status !== 'accepted' || !pack) return status as PlanState
  const at = pack.order.status
  if (at === 'awaiting_payment') return 'accepted'
  if (at === 'active') return 'active'
  if (at === 'cancelled') return pack.paidOnlinePaise ? 'cancelled' : 'offered'
  return 'done'
}

/** The oldest day of an assessment that still counts. */
export function oldestAssessment(now = today()) {
  const [year = 0, month = 0, day = 0] = now.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1 - ASSESSMENT_MONTHS, day)).toISOString().slice(0, 10)
}
export const usedOf = (row: Pick<PlanRow, 'pack'>, kind: 'used' | 'missed') => row.pack?.entries.filter((entry) => entry.kind === kind).length ?? 0

export async function planDtos(rows: PlanRow[], reader: 'customer' | 'partner'): Promise<PlanDto[]> {
  if (!rows.length) return []
  const packIds = rows.flatMap(({ packId }) => packId ?? [])
  const petIds = rows.map(({ petId }) => petId)
  const [{ training: { freeMisses } }, lessons, services, shown, consents, siblings] = await Promise.all([
    getSettings(),
    db.petBooking.findMany({ where: { packId: { in: packIds } }, include: { order: true }, orderBy: { startsAt: 'desc' } }),
    db.petService.findMany({ where: { id: { in: rows.map(({ lessonServiceId }) => lessonServiceId) } }, include: withPrices }),
    db.petProvider.findMany({ where: { AND: [{ id: { in: rows.map(({ providerId }) => providerId) } }, visible()] }, select: { id: true } }),
    db.petConsent.findMany({ where: { petId: { in: petIds }, endsAt: { gt: new Date() } } }),
    db.petTrainingPlan.findMany({ where: { petId: { in: petIds } }, include: { pack: { include: { order: true } } } }),
  ])
  return rows.map((row) => {
    const state = stateOf(row)
    const { pack, pet, provider } = row
    const mine = lessons.filter(({ packId }) => packId !== null && packId === row.packId)
    // A pack that was not paid in time is of no use to anyone.
    const shownPack = pack && (pack.paidOnlinePaise || state === 'accepted') ? packDto(pack, reader) : null
    const missed = mine.filter(({ order }) => order.status === 'no_show').length
    const isAvailable = shown.some(({ id }) => id === provider.id)
    const hasOpen = siblings.some((one) => one.id !== row.id && one.providerId === row.providerId && one.petId === row.petId && openPlanStates.includes(stateOf(one)))
    const isClosed = state === 'finished' || state === 'cancelled'
    return {
      id: row.id, state, name: row.name, goals: readSealed(row.goals), units: row.units, pricePaise: row.pricePaise, validDays: row.validDays, method: row.method, ownerLessons: row.ownerLessons,
      lesson: serviceDto(services.find(({ id }) => id === row.lessonServiceId)!),
      pet: { id: pet.id, name: pet.name, photo: pet.photo, species: pet.species as PlanDto['pet']['species'] },
      provider: { id: provider.id, name: provider.name, phone: provider.phone, isAvailable },
      customer: { name: row.customerName, phone: row.customerPhone },
      assessment: { id: row.assessmentId, day: dayOf(row.assessedOn)! },
      offeredAt: row.offeredAt.toISOString(),
      answerBy: state === 'offered' ? row.answerBy.toISOString() : null,
      reason: row.reason || (state === 'cancelled' ? pack!.cancelReason : ''),
      skills: row.skills.map(({ id, name, state: at }) => ({ id, name, state: at as PlanDto['skills'][number]['state'] })),
      homework: row.homework.map(({ id, text, photos, videoUrl, createdAt, doneAt }) => ({ id, text, photos, videoUrl, createdAt: createdAt.toISOString(), doneAt: doneAt?.toISOString() ?? null })),
      lessons: mine.map(({ orderId, startsAt, order }) => ({
        id: orderId, startsAt: startsAt.toISOString(), status: order.status as PlanDto['lessons'][number]['status'], ownerCame: row.ownerLessonIds.includes(orderId),
      })),
      used: usedOf(row, 'used'), missed: usedOf(row, 'missed'), freeMissesLeft: Math.max(0, freeMisses - missed), ownerCame: row.ownerLessonIds.length,
      pack: shownPack,
      canBook: state === 'active' && isAvailable && shownPack!.left > shownPack!.booked && shownPack!.endsOn! >= today(),
      canContinue: isClosed && !hasOpen && isAvailable && dayOf(row.assessedOn)! >= oldestAssessment(),
      canWriteNext: !openPlanStates.includes(state) && !hasOpen && isAvailable && dayOf(row.assessedOn)! >= oldestAssessment(),
      hasAskedToContinue: row.continueAskedAt !== null,
      canReadTrials: reader === 'partner' && (state === 'active' || state === 'offered') && consents.some(({ petId, providerId }) => petId === row.petId && providerId === row.providerId),
      summary: readSealed(row.summary),
      finishedAt: row.finishedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    }
  })
}

export const adminPlanDto = (row: PlanRow): AdminPlanDto => ({
  id: row.id, state: stateOf(row), name: row.name, method: row.method, units: row.units, pricePaise: row.pricePaise, ownerLessons: row.ownerLessons, ownerCame: row.ownerLessonIds.length,
  used: usedOf(row, 'used'), missed: usedOf(row, 'missed'), booked: row.pack ? bookedOf(row.pack) : 0,
  skillsDone: row.skills.filter(({ state }) => state === 'done').length, skills: row.skills.length,
  customer: { name: row.customerName, phone: row.customerPhone }, pet: row.pet.name,
  trainer: { id: row.provider.id, name: row.provider.name, phone: row.provider.phone, isPaused: row.provider.pausedAt !== null },
  createdAt: row.createdAt.toISOString(),
})

/** Finished assessments that a plan can still stand on. */
export const countsStill = (): Prisma.PetBookingWhereInput => ({ service: { serviceType: 'assessment' }, order: { status: 'completed' }, completedAt: { gte: dateOf(oldestAssessment())! } })
