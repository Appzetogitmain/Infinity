import { randomInt } from 'node:crypto'
import { isHairless } from '@contracts/pet-care'
import type { AdminApplicationDto, AdoptionAnimal, AnswerMeeting, ApplicationDto, ApplicationState, ApplyToAdopt, PlanMeeting, SignAgreement } from '@contracts/pet-care/adoption'
import { MAX_QUESTIONS, openApplicationStates } from '@contracts/pet-care/adoption'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { Account, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { mustBeFree } from './adoption.listings'
import { endOpen, lockListing, moveApplication, noteListing, type By, type Tx } from './adoption.moves'
import { closeApplication, tellApplication, tellEnded } from './adoption.push'
import { addMonths, agreementText, yearsOld } from './adoption.rules'
import { adminApplication, animalOf, applicationDto, applicationParts, stateOf, type ApplicationRow, type Details } from './adoption.view'
import { dateOf, plusMinutes, today } from './days'
import { tellCustomer, type Words } from './notices'
import { sealed } from './pets.service'
import { visible } from './providers.service'
import { getSettings } from './settings.service'

/** From the application to the handover. The shelter decides alone: nothing here ranks the applicants. */

const DAY = 24 * 60
/** Enough for someone who looks for a while, and a stop for someone who asks for every animal. */
const MAX_OPEN = 10
/** After so many wrong codes the applicant gets a new one, so nobody can try them all. */
const CODE_TRIES = 5
/** The same limits as in pets.service.ts. */
const MAX_PETS = 30
const FOLLOW_UP_MONTHS = [1, 3] as const
const newCode = () => String(randomInt(10_000)).padStart(4, '0')
const found = (animal: string) =>
  `${animal} has found a home with another family. Thank you for your kind application. Many other animals still wait for someone like you.`

/* ---------- Finding one ---------- */

export type Whose = { customerId: string } | { providerId: string }
const readerOf = (whose: Whose) => ('customerId' in whose ? 'customer' : 'partner')
const byOf = (whose: Whose, actorId: string): By => ({ actor: readerOf(whose), actorId })

export async function findApplication(id: string, whose: Whose | null) {
  const row = await db.petAdoptionApplication.findFirst({ where: { id, ...whose }, include: applicationParts })
  if (!row) throw ApiError.notFound('Application')
  return row
}
export const getApplication = async (id: string, whose: Whose): Promise<ApplicationDto> => applicationDto(await findApplication(id, whose), readerOf(whose))
export const listApplications = async (whose: Whose, listingId?: string): Promise<ApplicationDto[]> =>
  (await db.petAdoptionApplication.findMany({ where: { ...whose, ...(listingId ? { listingId } : {}) }, include: applicationParts, orderBy: { createdAt: 'desc' }, take: 300 })).map((row) =>
    applicationDto(row, readerOf(whose))
  )
export const listApplicationsForAdmin = async (status?: ApplicationState): Promise<AdminApplicationDto[]> =>
  (await db.petAdoptionApplication.findMany({ where: status ? { status } : {}, include: applicationParts, orderBy: { createdAt: 'desc' }, take: 500 })).map(adminApplication)

/** Runs one step with the lock on the listing, on a row that was read after the lock. `news` goes to the phone of the applicant afterwards. */
export async function step(id: string, whose: Whose, run: (tx: Tx, row: ApplicationRow) => Promise<unknown>, news: Words = null): Promise<ApplicationDto> {
  const { listingId, customerId } = await findApplication(id, whose)
  await db.$transaction(async (tx) => {
    await lockListing(tx, listingId)
    await run(tx, await tx.petAdoptionApplication.findUniqueOrThrow({ where: { id }, include: applicationParts }))
  })
  if (news) tellCustomer(customerId, id, ...news)
  return getApplication(id, whose)
}
const mustBe = (row: ApplicationRow, ...allowed: ApplicationState[]) => {
  if (!allowed.includes(stateOf(row))) throw ApiError.conflict('This cannot be done now.', 'INVALID_TRANSITION')
}
/** Reports of several people stop an adoption, not only the search. */
const mustNotBeHidden = ({ listing }: ApplicationRow) => {
  if (listing.hiddenAt) throw ApiError.conflict('Our team is looking at a report about this animal. Please wait until they have finished.', 'HIDDEN')
}
/** A shelter that was stopped, or that our team has not approved again, gives no animal away. Taking one back is always possible. */
async function mustBeOpenShelter(tx: Tx, { providerId }: ApplicationRow) {
  if (!(await tx.petProvider.count({ where: { AND: [{ id: providerId, works: { has: 'adoption' } }, visible()] } }))) {
    throw ApiError.conflict('You can go on with adoptions once our team has approved you.', 'NOT_APPROVED')
  }
}
const update = (tx: Tx, id: string, data: Prisma.PetAdoptionApplicationUncheckedUpdateInput) => tx.petAdoptionApplication.update({ where: { id }, data })

/* ---------- The applicant ---------- */

export async function apply(customer: Account, listingId: string, input: ApplyToAdopt, idempotencyKey: string): Promise<ApplicationDto> {
  const customerId = customer.id
  const { adoption } = await getSettings()
  if (input.birthDate > today()) throw ApiError.validation({ birthDate: 'This day has not come yet.' })
  if (yearsOld(input.birthDate, today()) < adoption.minAge) throw ApiError.validation({ birthDate: `You have to be at least ${adoption.minAge} years old to adopt.` })
  const { birthDate, home, why, photos, address, fullName } = input
  const details: Details = { birthDate, home: home.owned === 'own' ? { ...home, landlordAllows: null } : home, why, photos, address }
  const { id, isNew } = await db.$transaction(async (tx) => {
    await lockListing(tx, listingId)
    // Sent again after a bad network, the same key is the same application.
    const before = await tx.petAdoptionApplication.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey } } })
    if (before) return { id: before.id, isNew: false }
    const listing = await mustBeFree(tx, listingId)
    const open = await tx.petAdoptionApplication.findMany({ where: { customerId, status: { in: [...openApplicationStates] } } })
    if (open.some((one) => one.listingId === listingId)) throw ApiError.conflict('You have applied for this animal already.', 'ALREADY_APPLIED')
    if (open.length >= MAX_OPEN) throw ApiError.conflict(`You can have at most ${MAX_OPEN} open applications.`, 'TOO_MANY_APPLICATIONS')
    const row = await tx.petAdoptionApplication.create({
      data: {
        listingId, customerId, providerId: listing.providerId, idempotencyKey, fullName, phone: customer.phone, details: sealed(JSON.stringify(details)), answerBy: plusMinutes(new Date(), adoption.answerDays * DAY),
      },
    })
    await tx.petAdoptionEvent.create({ data: { listingId, applicationId: row.id, actor: 'customer', actorId: customerId, from: '', to: 'submitted' } })
    return { id: row.id, isNew: true }
  })
  if (isNew) void tellApplication(id)
  return getApplication(id, { customerId })
}

/** The place is free again when the approved one stops. */
async function stop(tx: Tx, row: ApplicationRow, by: By, reason: string) {
  await moveApplication(tx, row, 'withdrawn', by, reason, { endReason: reason })
  if (row.listing.approvedId === row.id) await tx.petAdoptionListing.update({ where: { id: row.listingId }, data: { approvedId: null } })
}
export async function withdraw(customerId: string, id: string, reason: string) {
  const whose = { customerId }
  const done = await step(id, whose, (tx, row) => stop(tx, row, byOf(whose, customerId), reason))
  void closeApplication(id)
  return done
}
export async function endForAdmin(staffId: string, id: string, reason: string): Promise<AdminApplicationDto> {
  const { customerId } = await findApplication(id, null)
  await step(id, { customerId }, (tx, row) => stop(tx, row, { actor: 'admin', actorId: staffId }, reason), ['Your application was ended', 'Open the app to see why.'])
  void closeApplication(id)
  await recordAudit(staffId, 'pet-care.adoption.end-application', 'pet_adoption_application', id, { reason })
  return adminApplication(await findApplication(id, null))
}

export const answerQuestion = (customerId: string, id: string, questionId: string, answer: string) =>
  step(id, { customerId }, async (tx, row) => {
    mustBe(row, 'screening', 'meeting')
    if (!row.questions.some((one) => one.id === questionId)) throw ApiError.notFound('Question')
    await tx.petAdoptionQuestion.update({ where: { id: questionId }, data: { answer: sealed(answer), answeredAt: new Date() } })
  })

export const answerMeeting = (customerId: string, id: string, { answer, wish }: AnswerMeeting) =>
  step(id, { customerId }, async (tx, row) => {
    mustBe(row, 'meeting')
    await update(tx, id, { meetingAnswer: answer, meetingWish: answer === 'other_time' ? sealed(wish) : '' })
  })

const sameName = (a: string, b: string) => a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase()
/** The text was fixed at the approval, so what is stored there is exactly what is signed here. */
export const sign = (customerId: string, id: string, { name }: SignAgreement) =>
  step(id, { customerId }, async (tx, row) => {
    mustBe(row, 'approved')
    mustNotBeHidden(row)
    if (row.signedAt) return
    if (row.signBy! <= new Date()) throw ApiError.conflict('The time to sign is over.', 'TOO_LATE')
    if (!sameName(name, row.fullName)) throw ApiError.validation({ name: `Type your name as in your application: ${row.fullName}.` })
    await update(tx, id, { signedName: name, signedAt: new Date() })
  })

/* ---------- The shelter ---------- */

/** The first answer: the shelter looks at it, and both can call each other from now on. */
export async function screen(providerId: string, actorId: string, id: string) {
  const whose = { providerId }
  const done = await step(id, whose, async (tx, row) => {
    // It would give the phone number of the applicant to someone who was just reported.
    mustNotBeHidden(row)
    await mustBeOpenShelter(tx, row)
    await moveApplication(tx, row, 'screening', byOf(whose, actorId))
  }, ['The shelter is looking at your application', 'You can call each other from now on.'])
  void closeApplication(id)
  return done
}
export const reject = (providerId: string, actorId: string, id: string, reason: string) =>
  step(id, { providerId }, (tx, row) => moveApplication(tx, row, 'rejected', byOf({ providerId }, actorId), reason, { endReason: reason }), ['The shelter has answered your application', 'Open the app to read it.'])

export const askQuestion = (providerId: string, id: string, question: string) =>
  step(id, { providerId }, async (tx, row) => {
    mustBe(row, 'screening', 'meeting')
    if (row.questions.length >= MAX_QUESTIONS) throw ApiError.conflict(`At most ${MAX_QUESTIONS} questions. Please call the applicant.`, 'TOO_MANY_QUESTIONS')
    await tx.petAdoptionQuestion.create({ data: { applicationId: id, question: sealed(question) } })
  }, ['The shelter has a question for you', 'Please answer it in the app.'])

/** Plans the meeting, or moves it to another time. The applicant answers again each time. */
export const planMeeting = (providerId: string, actorId: string, id: string, { kind, at, place, note }: PlanMeeting) =>
  step(id, { providerId }, async (tx, row) => {
    mustBe(row, 'screening', 'meeting')
    mustNotBeHidden(row)
    await mustBeOpenShelter(tx, row)
    if (new Date(at) <= new Date()) throw ApiError.validation({ at: 'This time is over. Choose a later one.' })
    const data = { meetingKind: kind, meetingAt: new Date(at), meetingPlace: place, meetingNote: sealed(note), meetingAnswer: 'waiting', meetingWish: '' }
    if (row.status === 'screening') await moveApplication(tx, row, 'meeting', byOf({ providerId }, actorId), '', data)
    else await update(tx, id, data)
  }, ['The shelter wants to meet you', 'Open the app to see when, and answer there.'])

/** Only one can be approved at a time. The others stay where they are, in case it does not come to a handover. */
export async function approve(providerId: string, actorId: string, id: string, own: string) {
  const { adoption } = await getSettings()
  return step(id, { providerId }, async (tx, row) => {
    mustBe(row, 'meeting')
    mustNotBeHidden(row)
    await mustBeOpenShelter(tx, row)
    const listing = await tx.petAdoptionListing.findUniqueOrThrow({ where: { id: row.listingId } })
    if (listing.approvedId) throw ApiError.conflict('Someone else is approved for this animal already.', 'ALREADY_APPROVED')
    if (listing.status !== 'open') throw ApiError.conflict('This animal is not offered any more.', 'NOT_OPEN')
    const animal = animalOf(row.listing.live!)
    const day = new Date().toLocaleDateString('en-IN', { dateStyle: 'long', timeZone: 'Asia/Kolkata' })
    await moveApplication(tx, row, 'approved', byOf({ providerId }, actorId), '', {
      agreement: agreementText({ animal, shelter: row.listing.provider.name, adopter: row.fullName, own, day }), signBy: plusMinutes(new Date(), adoption.signDays * DAY), code: newCode(), codeAttempts: 0,
    })
    await tx.petAdoptionListing.update({ where: { id: row.listingId }, data: { approvedId: id } })
  }, ['Your application is approved', 'Please sign the agreement in the app in time.'])
}

/** A wrong try is saved in a transaction of its own, so that refusing the handover does not undo it. */
async function checkCode(providerId: string, id: string, given: string) {
  let isWrong = false
  let isNew = false
  await step(id, { providerId }, async (tx, row) => {
    mustBe(row, 'approved')
    await mustBeOpenShelter(tx, row)
    if (!row.signedAt) throw ApiError.conflict('The agreement is not signed yet.', 'NOT_SIGNED')
    isWrong = row.code !== given
    isNew = isWrong && row.codeAttempts + 1 >= CODE_TRIES
    if (isWrong) await update(tx, id, isNew ? { code: newCode(), codeAttempts: 0 } : { codeAttempts: { increment: 1 } })
  })
  if (isWrong) throw ApiError.validation({ code: isNew ? 'Too many wrong codes. The applicant now sees a new one.' : 'This code is wrong. Ask the applicant to read it again.' })
}

/** The animal goes home: the new pet, the dates of the follow-ups and the kind message to the others, all or nothing. */
export async function handOver(providerId: string, actorId: string, id: string, code: string) {
  await checkCode(providerId, id, code)
  let ended: string[] = []
  const done = await step(id, { providerId }, async (tx, row) => {
    mustBe(row, 'approved')
    mustNotBeHidden(row)
    await mustBeOpenShelter(tx, row)
    if (row.listing.approvedId !== id || !row.signedAt) throw ApiError.conflict('This cannot be done now.', 'INVALID_TRANSITION')
    const by = byOf({ providerId }, actorId)
    const petId = await createPet(tx, row)
    await moveApplication(tx, row, 'adopted', by, '', { adoptedAt: new Date(), petId })
    await tx.petAdoptionFollowUp.createMany({ data: FOLLOW_UP_MONTHS.map((months) => ({ applicationId: id, months, dueOn: dateOf(addMonths(today(), months))! })) })
    ended = await endOpen(tx, row.listingId, found(animalOf(row.listing.live!).name), id)
    if (row.listing.nextId) await tx.petAdoptionVersion.update({ where: { id: row.listing.nextId }, data: { state: 'replaced' } })
    await tx.petAdoptionListing.update({ where: { id: row.listingId }, data: { status: 'adopted', isReserved: false, nextId: null } })
    await noteListing(tx, row.listingId, { ...by, from: 'open', to: 'adopted' })
  }, ['Welcome home', 'Your new pet is in the app now, with its papers. Please look through its profile.'])
  tellEnded(ended)
  return done
}

/** Animals that were listed before shelters were asked get "short", like every new profile, and the adopter is told to look. */
const coatOf = (kind: AdoptionAnimal['species'], coat: AdoptionAnimal['coat']) => (isHairless(kind) ? 'none' : (coat ?? 'short'))

/** The profile the adopter goes on with, as pets.service.ts would save it, with what the shelter knows about its health. */
async function createPet(tx: Tx, { customerId, providerId, listing }: ApplicationRow) {
  if ((await tx.petProfile.count({ where: { ownerId: customerId, isArchived: false } })) >= MAX_PETS) {
    throw ApiError.conflict(`The applicant has ${MAX_PETS} pets in the app already. One has to be removed there first.`, 'TOO_MANY_PETS')
  }
  const { name, species, breed, sex, birthMonth, size, coat, temperament, behaviourNote, photos, vaccinations, illnesses, specialNeeds } = animalOf(listing.live!)
  const pet = await tx.petProfile.create({
    data: { ownerId: customerId, name, species, breed, sex, birthDate: dateOf(`${birthMonth}-01`), size, coat: coatOf(species, coat), temperament, behaviourNote, photo: photos[0] ?? '' },
  })
  const from = { petId: pet.id, providerId }
  const notes = [['Known illnesses', illnesses], ['Special needs', specialNeeds]] as const
  await tx.petHealthRecord.createMany({
    data: [
      ...vaccinations.map(({ title, vaccine, happenedOn, validUntil }) => ({ ...from, kind: 'vaccination', title, vaccine, happenedOn: dateOf(happenedOn), validUntil: dateOf(validUntil) })),
      // Health records have no kind for an illness. Under the medicines both the owner and a vet read it.
      ...notes.filter(([, note]) => note).map(([title, note]) => ({ ...from, kind: 'medicine', title, note: sealed(note), happenedOn: dateOf(today()) })),
    ],
  })
  return pet.id
}

/* ---------- Time limits ---------- */

/** An application without an answer is never refused by itself: our team sees it. Only an agreement nobody signs ends. */
export async function keepAdoptionLimits() {
  const late = await db.petAdoptionApplication.findMany({ where: { status: 'approved', signedAt: null, signBy: { lte: new Date() }, listing: { hiddenAt: null } }, take: 100 })
  for (const { id, customerId } of late) {
    let isStopped = false
    await step(id, { customerId }, async (tx, row) => {
      // At this very moment it was signed, withdrawn, hidden, or got more time after a report.
      isStopped = row.status === 'approved' && !row.signedAt && row.signBy! <= new Date() && !row.listing.hiddenAt
      if (isStopped) await stop(tx, row, { actor: 'system' }, 'The agreement was not signed in time.')
    })
    if (isStopped) tellCustomer(customerId, id, 'Your application has ended', 'The agreement was not signed in time.')
  }
}
