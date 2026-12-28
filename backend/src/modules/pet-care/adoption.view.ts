import type { Address } from '@contracts/addresses'
import type {
  AdminApplicationDto, AdminListingDto, AdoptionAnimal, AdoptionEvent, AdoptionHome, AdoptionListingDto, ApplicationDto, ApplicationState, ListingMark, ListingState, OwnedListingDto, VersionState,
} from '@contracts/pet-care/adoption'
import { adoptionAnimalSchema, openApplicationStates } from '@contracts/pet-care/adoption'
import { metersBetween, type Point } from '@/core/location/geo'
import type { PetAdoptionEvent, PetProvider, Prisma } from '@/generated/prisma/client'
import { addDays, dayOf, today } from './days'
import { yearsOld } from './adoption.rules'
import { readSealed } from './pets.service'

/** What each reader sees of a listing and an application. */

/** The card for a follow-up shows some days before it is due, and the shelter is told when it is this late. */
const EARLY_DAYS = 3
export const LATE_DAYS = 14

const oldestFirst = { orderBy: { createdAt: 'asc' } } as const
export const listingParts = {
  provider: true, live: true, next: true, events: { where: { applicationId: null }, ...oldestFirst }, applications: { where: { status: { in: [...openApplicationStates] } } }, reports: { where: { closedAt: null } },
} satisfies Prisma.PetAdoptionListingInclude
export type ListingRow = Prisma.PetAdoptionListingGetPayload<{ include: typeof listingParts }>
export const applicationParts = {
  listing: { include: { provider: true, live: true } }, questions: oldestFirst, followUps: { orderBy: { dueOn: 'asc' } }, events: oldestFirst,
} satisfies Prisma.PetAdoptionApplicationInclude
export type ApplicationRow = Prisma.PetAdoptionApplicationGetPayload<{ include: typeof applicationParts }>

export const animalOf = (version: { content: unknown }): AdoptionAnimal => adoptionAnimalSchema.parse(version.content)
export const stateOf = ({ status }: { status: string }) => status as ApplicationState
export const isOpenState = (status: string) => (openApplicationStates as readonly string[]).includes(status)

/** What the applicant wrote, kept sealed in one text. */
export type Details = { birthDate: string; home: AdoptionHome; why: string; photos: string[]; address: Address }
export const detailsOf = ({ details }: { details: string }) => JSON.parse(readSealed(details)) as Details

const eventDto = ({ actor, from, to, note, createdAt }: PetAdoptionEvent): AdoptionEvent => ({ actor: actor as AdoptionEvent['actor'], from, to, note, at: createdAt.toISOString() })
const iso = (at: Date | null) => at?.toISOString() ?? null
const shelterDto = ({ id, name, area, city, image }: PetProvider) => ({ id, name, area, city, image })

/* ---------- Listings ---------- */

type Public = Pick<ListingRow, 'id' | 'status' | 'isReserved' | 'approvedId' | 'provider'> & { live: { content: unknown } }
/** Only ever the approved version. */
export function publicListing(row: Public, more: { from: Point | null; myApplicationId: string | null; minAge: number; answerDays: number }): AdoptionListingDto {
  const isReserved = row.isReserved || row.approvedId !== null
  const { from, ...rest } = more
  return {
    ...rest, id: row.id, animal: animalOf(row.live), shelter: shelterDto(row.provider), isReserved,
    distanceKm: from && Math.round(metersBetween(row.provider, from) / 100) / 10,
    canApply: row.status === 'open' && !isReserved && row.provider.isAccepting && !more.myApplicationId,
  }
}

export const ownedListing = (row: ListingRow): OwnedListingDto => ({
  id: row.id, status: row.status as ListingState, isReserved: row.isReserved, hasApproved: row.approvedId !== null && row.status === 'open',
  isHidden: row.hiddenAt !== null, removeReason: row.removeReason, live: row.live && animalOf(row.live),
  next: row.next && { state: row.next.state as VersionState, animal: animalOf(row.next), reason: row.next.reason, sentAt: row.next.sentAt.toISOString() },
  open: row.applications.length, waiting: row.applications.filter(({ status }) => status === 'submitted').length,
  events: row.events.map(eventDto), createdAt: row.createdAt.toISOString(),
})

export const adminListing = (row: ListingRow): AdminListingDto => ({
  ...ownedListing(row), shelter: { id: row.provider.id, name: row.provider.name, phone: row.provider.phone, city: row.provider.city },
  nextId: row.nextId, marks: ((row.next ?? row.live)?.marks ?? []) as ListingMark[], openReports: row.reports.length,
})

/* ---------- Applications ---------- */

export const isAnswerLate = ({ status, answerBy }: Pick<ApplicationRow, 'status' | 'answerBy'>, now = new Date()) => status === 'submitted' && answerBy < now
type Follow = { dueOn: Date; sentAt: Date | null }
const isNow = (row: ApplicationRow) => row.status === 'adopted' && !row.returnAskedAt
export const isFollowUpDue = (row: ApplicationRow, { dueOn, sentAt }: Follow, day = today()) => isNow(row) && !sentAt && dayOf(dueOn)! <= addDays(day, EARLY_DAYS)
export const isFollowUpLate = (row: ApplicationRow, { dueOn, sentAt }: Follow, day = today()) => isNow(row) && !sentAt && addDays(dayOf(dueOn)!, LATE_DAYS) <= day

export function applicationDto(row: ApplicationRow, reader: 'customer' | 'partner'): ApplicationDto {
  const { listing } = row
  const { birthDate, home, why, photos, address } = detailsOf(row)
  const status = stateOf(row)
  const isOwner = reader === 'customer'
  // It was sent for one decision. After that only the applicant reads it.
  const mayRead = isOwner || !['rejected', 'withdrawn'].includes(status)
  // After a rejection, a withdrawal or a return the shelter has no more use for them.
  const mayCall = ['screening', 'meeting', 'approved'].includes(status) || (status === 'adopted' && !row.returnedAt)
  const mayVisit = mayCall && status !== 'screening'
  const { name, species, breed, sex, birthMonth, size, photos: pictures, noSmallChildren, needsGarden, needsExperience } = animalOf(listing.live!)
  return {
    id: row.id, status, listingId: row.listingId,
    animal: { name, species, breed, sex, birthMonth, size, photos: pictures, noSmallChildren, needsGarden, needsExperience },
    shelter: { ...shelterDto(listing.provider), phone: status === 'submitted' ? '' : listing.provider.phone, addressLine: listing.provider.addressLine },
    applicant: {
      fullName: row.fullName, age: yearsOld(birthDate, today()), city: address.city,
      phone: isOwner || mayCall ? row.phone : '', address: isOwner || mayVisit ? address : null,
    },
    home: mayRead ? home : null, why: mayRead ? why : '', photos: isOwner || isOpenState(status) ? photos : [], answerBy: row.answerBy.toISOString(), isAnswerLate: isAnswerLate(row),
    questions: row.questions.map((one) => ({ id: one.id, question: readSealed(one.question), answer: mayRead ? readSealed(one.answer) : '', askedAt: one.createdAt.toISOString(), answeredAt: iso(one.answeredAt) })),
    meeting: row.meetingAt && {
      kind: row.meetingKind as 'visit', at: row.meetingAt.toISOString(), place: row.meetingPlace, note: readSealed(row.meetingNote), answer: row.meetingAnswer as 'waiting', wish: mayRead ? readSealed(row.meetingWish) : '',
    },
    agreement: row.signBy && { text: row.agreement, signBy: row.signBy.toISOString(), signedName: row.signedName, signedAt: iso(row.signedAt) },
    code: isOwner && status === 'approved' && row.signedAt ? row.code : null,
    adoptedAt: iso(row.adoptedAt), petId: isOwner ? row.petId : null,
    followUps: row.followUps.map((one) => ({
      id: one.id, months: one.months, dueOn: dayOf(one.dueOn)!, photos: one.photos, note: readSealed(one.note), sentAt: iso(one.sentAt), answer: readSealed(one.answer), answeredAt: iso(one.answeredAt),
      isDue: isFollowUpDue(row, one), isLate: isFollowUpLate(row, one),
    })),
    comeback: row.returnAskedAt && { reason: readSealed(row.returnReason), askedAt: row.returnAskedAt.toISOString(), day: iso(row.returnDay), note: row.returnNote, returnedAt: iso(row.returnedAt) },
    endReason: row.endReason, canWithdraw: isOwner && isOpenState(status), events: row.events.map(eventDto), createdAt: row.createdAt.toISOString(),
  }
}

/** It waits longer than it should: no first answer, signed and not handed over, or no day for a return. */
export function isStuck(row: Pick<ApplicationRow, 'status' | 'answerBy' | 'signBy' | 'signedAt' | 'returnAskedAt' | 'returnDay' | 'returnedAt'>, now = new Date()) {
  const twoDaysAgo = new Date(now.getTime() - 2 * 86_400_000)
  if (row.status === 'approved') return row.signedAt !== null && row.signBy !== null && row.signBy < now
  if (row.status === 'adopted') return row.returnAskedAt !== null && !row.returnedAt && (row.returnDay ?? row.returnAskedAt) < twoDaysAgo
  return isAnswerLate(row, now)
}

/** The states only. What the applicant wrote, and the words of a reason, stay between them and the shelter. */
export const adminApplication = (row: ApplicationRow): AdminApplicationDto => ({
  id: row.id, status: stateOf(row), animal: animalOf(row.listing.live!).name, listingId: row.listingId, applicantName: row.fullName,
  shelter: { name: row.listing.provider.name, phone: row.listing.provider.phone }, isAnswerLate: isAnswerLate(row), signedAt: iso(row.signedAt), adoptedAt: iso(row.adoptedAt),
  returnAskedAt: iso(row.returnAskedAt), returnedAt: iso(row.returnedAt), isStuck: isStuck(row), createdAt: row.createdAt.toISOString(),
  events: row.events.map((one) => ({ ...eventDto(one), note: ['system', 'admin'].includes(one.actor) ? one.note : '' })),
})
