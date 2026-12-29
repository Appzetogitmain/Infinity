import type {
  HsCredits, HsLeaveInput, HsPackInput, HsQuestionInput, HsSettings, HsTraining, HsVideoInput, HsWorkerInput,
} from '@contracts/home-services'
import { hsPackSchema } from '@contracts/home-services'
import { recordAudit } from '@/core/audit/audit'
import { pushNotice } from '@/core/notifications/push'
import { balanceOf, lockWallet, postEntry } from '@/core/payments/wallet'
import { db } from '@/config/database'
import type { HomeServiceProfessional, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { getSettings, unique } from './catalog.service'
import { nextTryAt, scoreOf, trainedLevel } from './home-services.rules'

/** Credits, subscriptions, training, time away and helpers of the professionals. */

const DAY = 86_400_000
type Client = Prisma.TransactionClient

/* ---------- Credits and subscriptions ---------- */

export const packs = async (onlyShown = false) =>
  hsPackSchema.array().parse(await db.homeServicePack.findMany({ where: onlyShown ? { isActive: true } : {}, orderBy: [{ kind: 'asc' }, { sortOrder: 'asc' }, { pricePaise: 'asc' }] }))

export async function savePack(staffId: string, input: HsPackInput, id?: string) {
  const row = await unique('name', 'This could not be saved.', () => (id ? db.homeServicePack.update({ where: { id }, data: input }) : db.homeServicePack.create({ data: input })))
  await recordAudit(staffId, 'home-services.pack.save', 'home_service_packs', row.id, { pricePaise: input.pricePaise })
  return { id: row.id }
}

async function addCredits(tx: Client, professionalId: string, amount: number, title: string) {
  await tx.homeServiceProfessional.update({ where: { id: professionalId }, data: { credits: { increment: amount } } })
  await tx.homeServiceCreditEntry.create({ data: { professionalId, amount, title } })
}

export async function credits(p: HomeServiceProfessional): Promise<HsCredits> {
  const [me, list, entries, balancePaise] = await Promise.all([
    db.homeServiceProfessional.findUniqueOrThrow({ where: { id: p.id } }),
    packs(true),
    db.homeServiceCreditEntry.findMany({ where: { professionalId: p.id }, orderBy: { createdAt: 'desc' }, take: 100 }),
    p.accountId ? balanceOf(p.accountId) : 0,
  ])
  return {
    credits: me.credits,
    subscriptionEndsAt: me.subscriptionEndsAt?.toISOString() ?? null,
    balancePaise,
    packs: list,
    entries: entries.map((e) => ({ id: e.id, amount: e.amount, title: e.title, createdAt: e.createdAt.toISOString() })),
  }
}

/** Paid from the balance of the professional. */
export async function buyPack(p: HomeServiceProfessional, accountId: string, packId: string) {
  const pack = await db.homeServicePack.findFirst({ where: { id: packId, isActive: true } })
  if (!pack) throw ApiError.notFound('Pack')
  await db.$transaction(async (tx) => {
    await lockWallet(tx, accountId)
    if ((await balanceOf(accountId, tx)) < pack.pricePaise) throw ApiError.conflict('Your balance is too low for this.', 'BALANCE_TOO_LOW')
    // The entry of the purchase gives the reference, so each purchase is its own.
    const { id } = await tx.homeServiceCreditEntry.create({ data: { professionalId: p.id, amount: pack.credits, title: pack.name } })
    await postEntry(tx, { accountId, amountPaise: -pack.pricePaise, kind: 'home-services.pack', reference: `home-services:pack:${id}` })
    const now = await tx.homeServiceProfessional.findUniqueOrThrow({ where: { id: p.id } })
    const from = Math.max(Date.now(), now.subscriptionEndsAt?.getTime() ?? 0)
    await tx.homeServiceProfessional.update({
      where: { id: p.id },
      data: { credits: { increment: pack.credits }, ...(pack.days ? { subscriptionEndsAt: new Date(from + pack.days * DAY) } : {}) },
    })
  })
  return credits(p)
}

export async function giveCredits(staffId: string, professionalId: string, amount: number, title: string) {
  const p = await db.homeServiceProfessional.findUnique({ where: { id: professionalId } })
  if (!p) throw ApiError.notFound('Professional')
  if (p.credits + amount < 0) throw ApiError.validation({ amount: `They have ${p.credits} credits.` })
  await db.$transaction((tx) => addCredits(tx, professionalId, amount, title))
  await recordAudit(staffId, 'home-services.credits.give', 'home_service_professionals', professionalId, { amount, title })
  return { id: professionalId }
}

/** Takes the credits of an accepted job. Gives how many, to put them back when the customer cancels. */
export async function payForJob(tx: Client, p: HomeServiceProfessional, settings: HsSettings, title: string) {
  const amount = settings.creditsPerJob
  if (!amount || (p.subscriptionEndsAt && p.subscriptionEndsAt > new Date())) return 0
  const { count } = await tx.homeServiceProfessional.updateMany({ where: { id: p.id, credits: { gte: amount } }, data: { credits: { decrement: amount } } })
  if (!count) throw ApiError.conflict(`This job needs ${amount} credits. Buy some under More.`, 'NO_CREDITS')
  await tx.homeServiceCreditEntry.create({ data: { professionalId: p.id, amount: -amount, title } })
  return amount
}

export const returnCredits = (tx: Client, professionalId: string, amount: number, title: string) => addCredits(tx, professionalId, amount, title)

/* ---------- Training ---------- */

export async function adminTraining() {
  const orderBy = { sortOrder: 'asc' as const }
  const [videos, questions] = await Promise.all([db.homeServiceVideo.findMany({ orderBy }), db.homeServiceQuestion.findMany({ orderBy })])
  return { videos, questions }
}

export async function saveVideo(staffId: string, input: HsVideoInput, id?: string) {
  const row = await unique('title', 'This could not be saved.', () => (id ? db.homeServiceVideo.update({ where: { id }, data: input }) : db.homeServiceVideo.create({ data: input })))
  await recordAudit(staffId, 'home-services.video.save', 'home_service_videos', row.id)
  return { id: row.id }
}

export async function saveQuestion(staffId: string, input: HsQuestionInput, id?: string) {
  const row = await unique('text', 'This could not be saved.', () => (id ? db.homeServiceQuestion.update({ where: { id }, data: input }) : db.homeServiceQuestion.create({ data: input })))
  await recordAudit(staffId, 'home-services.question.save', 'home_service_questions', row.id)
  return { id: row.id }
}

export async function training(p: HomeServiceProfessional): Promise<HsTraining> {
  const [{ videos, questions }, settings, me] = await Promise.all([adminTraining(), getSettings(), db.homeServiceProfessional.findUniqueOrThrow({ where: { id: p.id } })])
  const isPassed = (me.trainingScore ?? -1) >= settings.trainingPassPercent
  return {
    videos: videos.filter((v) => v.isActive),
    questions: questions.filter((q) => q.isActive).map(({ id, text, options }) => ({ id, text, options })),
    score: me.trainingScore,
    passPercent: settings.trainingPassPercent,
    isPassed,
    nextTryAt: isPassed ? null : (nextTryAt(me.trainedAt)?.toISOString() ?? null),
  }
}

export async function takeTest(p: HomeServiceProfessional, answers: { id: string; option: number }[]) {
  const now = await training(p)
  if (now.isPassed) throw ApiError.conflict('You have already passed the test.', 'PASSED')
  if (now.nextTryAt) throw ApiError.conflict('You can try again one day after your last test.', 'TOO_SOON')
  const questions = await db.homeServiceQuestion.findMany({ where: { isActive: true } })
  if (!questions.length) throw ApiError.conflict('There is no test yet.', 'NO_TEST')
  const score = scoreOf(questions, answers)
  const settings = await getSettings()
  // A test can lift a professional, but takes nothing away that they earned with their work.
  const level = settings.levelsEnabled ? Math.min(p.level, trainedLevel(score, settings.trainingPassPercent)) : p.level
  await db.homeServiceProfessional.update({ where: { id: p.id }, data: { trainingScore: score, trainedAt: new Date(), level } })
  return training(p)
}

/* ---------- Time away ---------- */

export const isAway = async (professionalId: string, now = new Date()) =>
  (await db.homeServiceLeave.count({ where: { professionalId, status: 'approved', startsAt: { lte: now }, endsAt: { gt: now } } })) > 0

export async function leaves(professionalId?: string) {
  const rows = await db.homeServiceLeave.findMany({ where: { professionalId }, include: { professional: true }, orderBy: { createdAt: 'desc' }, take: 300 })
  return rows.map((l) => ({
    id: l.id, professional: l.professional.name, phone: l.professional.phone, startsAt: l.startsAt.toISOString(), endsAt: l.endsAt.toISOString(),
    reason: l.reason, status: l.status, note: l.note, createdAt: l.createdAt.toISOString(),
  }))
}

export async function askLeave(p: HomeServiceProfessional, input: HsLeaveInput) {
  if (Date.parse(input.endsAt) <= Date.now()) throw ApiError.validation({ endsAt: 'This time is over.' })
  if (await db.homeServiceLeave.count({ where: { professionalId: p.id, status: 'asked' } })) {
    throw ApiError.conflict('Your last request has not been answered yet.', 'ALREADY_ASKED')
  }
  await db.homeServiceLeave.create({ data: { professionalId: p.id, reason: input.reason, startsAt: new Date(input.startsAt), endsAt: new Date(input.endsAt) } })
  return leaves(p.id)
}

export async function answerLeave(staffId: string, id: string, approve: boolean, note: string) {
  const { count } = await db.homeServiceLeave.updateMany({ where: { id, status: 'asked' }, data: { status: approve ? 'approved' : 'refused', note } })
  if (!count) throw ApiError.conflict('This request was already answered.', 'ANSWERED')
  await recordAudit(staffId, 'home-services.leave.answer', 'home_service_leaves', id, { approve })
  const { professional } = await db.homeServiceLeave.findUniqueOrThrow({ where: { id }, include: { professional: true } })
  if (professional.accountId) void pushNotice([professional.accountId], { key: `hs-leave:${id}`, title: approve ? 'Your time away is approved' : 'Your time away was refused', body: note || 'Open the app to see it.' })
  return { id }
}

/* ---------- Helpers ---------- */

const openJobs = { order: { status: { in: ['assigned', 'on_the_way', 'in_progress', 'work_done'] } } }

export async function workers(professionalId?: string) {
  const rows = await db.homeServiceWorker.findMany({
    where: { professionalId }, include: { professional: true, _count: { select: { bookings: { where: openJobs } } } }, orderBy: { name: 'asc' }, take: 500,
  })
  return rows.map((w) => ({ id: w.id, name: w.name, phone: w.phone, isActive: w.isActive, professional: w.professional.name, jobs: w._count.bookings }))
}

export async function saveWorker(p: HomeServiceProfessional, input: HsWorkerInput, id?: string) {
  if (id) {
    const { count } = await db.homeServiceWorker.updateMany({ where: { id, professionalId: p.id }, data: input })
    if (!count) throw ApiError.notFound('Helper')
  } else await db.homeServiceWorker.create({ data: { ...input, professionalId: p.id } })
  return workers(p.id)
}

export async function mustOwnWorker(p: HomeServiceProfessional, id: string) {
  if (!(await db.homeServiceWorker.count({ where: { id, professionalId: p.id, isActive: true } }))) throw ApiError.validation({ workerId: 'Choose one of your active helpers.' })
}
