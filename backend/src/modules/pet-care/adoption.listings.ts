import type {
  AdminListingDto, AdoptionAnimal, AdoptionAnimalInput, AdoptionListingDto, AdoptionPage, BrowseAdoption, DecideListing, DecideReports, ListingMark, ListingReportDto, ListingState, OwnedListingDto, ReportListing, ReportReason,
} from '@contracts/pet-care/adoption'
import { ADOPTION_PAGE, openApplicationStates } from '@contracts/pet-care/adoption'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { boxAround, metersBetween } from '@/core/location/geo'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { endOpen, lockListing, noteListing, type By, type Tx } from './adoption.moves'
import { closeApplication } from './adoption.push'
import { fits, hashOfPhoto, marksOf, wildIn } from './adoption.rules'
import { adminListing, animalOf, listingParts, ownedListing, publicListing } from './adoption.view'
import { plusMinutes, today } from './days'
import { readSealed, sealed } from './pets.service'
import { visible } from './providers.service'
import { getSettings } from './settings.service'

/** The animals of the shelters: written by a shelter, looked at by our team, and only then seen by customers. */

const MAX_LISTINGS = 200
const NEAR_KM = 100
/** So many different people hide a listing until our team has looked. */
const REPORTS_TO_HIDE = 3
const GONE = 'Thank you for wanting to give this animal a home. The shelter does not offer it for adoption any more, so your application is closed. We hope you find another friend.'

/** What customers may see now. An unreviewed listing has no live version, so it is never among them. */
const shown = (): Prisma.PetAdoptionListingWhereInput => ({ status: 'open', hiddenAt: null, liveId: { not: null }, provider: { AND: [visible(), { works: { has: 'adoption' } }] } })

/* ---------- Customers ---------- */

export async function browse(customerId: string, query: BrowseAdoption): Promise<AdoptionPage> {
  const { latitude, longitude, page, species, maxKm = NEAR_KM } = query
  const from = latitude !== undefined && longitude !== undefined ? { latitude, longitude } : null
  const provider = { AND: [visible(), { works: { has: 'adoption' }, isAccepting: true }, ...(from ? [boxAround(from, maxKm)] : [])] }
  const [rows, mine, { adoption }] = await Promise.all([
    db.petAdoptionListing.findMany({ where: { ...shown(), provider, ...(species ? { live: { species } } : {}) }, include: { provider: true, live: true }, orderBy: { createdAt: 'desc' }, take: 1000 }),
    db.petAdoptionApplication.findMany({ where: { customerId, status: { in: [...openApplicationStates] } } }),
    getSettings(),
  ])
  const day = today()
  const found = rows
    .filter((row) => fits(animalOf(row.live!), row.provider, query, day) && (!from || metersBetween(row.provider, from) <= maxKm * 1000))
    .map((row) => publicListing({ ...row, live: row.live! }, { from, myApplicationId: mine.find(({ listingId }) => listingId === row.id)?.id ?? null, minAge: adoption.minAge, answerDays: adoption.answerDays }))
    // Those that can still find a home first, then the nearest. The sort keeps the newest first among equals.
    .sort((a, b) => Number(a.isReserved) - Number(b.isReserved) || (a.distanceKm ?? 0) - (b.distanceKm ?? 0))
  return { listings: found.slice((page - 1) * ADOPTION_PAGE, page * ADOPTION_PAGE), total: found.length, page }
}

export async function getPublic(customerId: string, id: string): Promise<AdoptionListingDto> {
  const [row, mine, { adoption }] = await Promise.all([
    db.petAdoptionListing.findFirst({ where: { id, ...shown() }, include: { provider: true, live: true } }),
    db.petAdoptionApplication.findFirst({ where: { customerId, listingId: id, status: { in: [...openApplicationStates] } } }),
    getSettings(),
  ])
  if (!row?.live) throw ApiError.notFound('Animal')
  return publicListing({ ...row, live: row.live }, { from: null, myApplicationId: mine?.id ?? null, minAge: adoption.minAge, answerDays: adoption.answerDays })
}

/** Checked again while the listing is locked, so nobody applies for an animal that was just reserved or closed. */
export async function mustBeFree(tx: Tx, id: string) {
  const row = await tx.petAdoptionListing.findFirst({ where: { id, ...shown() }, include: { provider: true } })
  if (!row) throw ApiError.notFound('Animal')
  if (row.isReserved || row.approvedId) throw ApiError.conflict('The shelter has someone in mind for this animal, so nobody can apply now.', 'RESERVED')
  if (!row.provider.isAccepting) throw ApiError.conflict('This shelter takes no applications right now.', 'NOT_ACCEPTING')
  return row
}

/** One open report of each customer counts. A second one replaces the first. */
export async function report(customerId: string, listingId: string, { reason, note }: ReportListing) {
  await db.$transaction(async (tx) => {
    await lockListing(tx, listingId)
    const row = await tx.petAdoptionListing.findUnique({ where: { id: listingId } })
    // Someone who applied may report it also when it is not public any more.
    const maySee = row && ((await tx.petAdoptionListing.count({ where: { id: listingId, ...shown() } })) || (await tx.petAdoptionApplication.count({ where: { listingId, customerId } })))
    if (!maySee) throw ApiError.notFound('Animal')
    const data = { reason, note: sealed(note) }
    const { count } = await tx.petAdoptionReport.updateMany({ where: { listingId, customerId, closedAt: null }, data })
    if (!count) await tx.petAdoptionReport.create({ data: { ...data, listingId, customerId } })
    const open = await tx.petAdoptionReport.count({ where: { listingId, closedAt: null } })
    if (row.status === 'open' && !row.hiddenAt && open >= REPORTS_TO_HIDE) {
      await tx.petAdoptionListing.update({ where: { id: listingId }, data: { hiddenAt: new Date() } })
      await noteListing(tx, listingId, { actor: 'system', from: row.status, to: 'hidden', note: 'Several people reported it. Our team looks at it.' })
    }
  })
  return null
}

/* ---------- The shelter ---------- */

async function read(id: string, providerId?: string) {
  const row = await db.petAdoptionListing.findFirst({ where: { id, ...(providerId ? { providerId } : {}) }, include: listingParts })
  if (!row) throw ApiError.notFound('Animal')
  return row
}
export const getOwned = async (providerId: string, id: string): Promise<OwnedListingDto> => ownedListing(await read(id, providerId))
export const listOwned = async (providerId: string): Promise<OwnedListingDto[]> =>
  (await db.petAdoptionListing.findMany({ where: { providerId }, include: listingParts, orderBy: { createdAt: 'desc' }, take: 500 })).map(ownedListing)

/** What is refused at once. Everything else is for an admin to judge. */
function check(animal: AdoptionAnimal) {
  const wild = wildIn(animal.breed)
  if (wild) throw ApiError.validation({ breed: `"${wild}" is a protected wild animal in India. It cannot be kept or listed. Please call the forest department.` })
  if (animal.birthMonth > today().slice(0, 7)) throw ApiError.validation({ birthMonth: 'This month has not come yet.' })
  if (animal.vaccinations.some(({ happenedOn }) => happenedOn > today())) throw ApiError.validation({ vaccinations: 'A vaccination has a day that has not come yet.' })
}

/** The same photo in the listing of another animal, of this shelter or another one. */
async function samePhoto(tx: Tx, listingId: string, photoHashes: string[]): Promise<ListingMark[]> {
  const others = await tx.petAdoptionVersion.findMany({
    where: { listingId: { not: listingId }, photoHashes: { hasSome: photoHashes } }, include: { listing: { include: { provider: true } } }, orderBy: { createdAt: 'asc' }, take: 50,
  })
  const found = [...new Set(others.map((one) => `${animalOf(one).name} of ${one.listing.provider.name}`))]
  return found.length ? [{ kind: 'photo', found: found.slice(0, 10).join(', ') }] : []
}

/** Saves the words of a shelter for our team to look at. What customers see stays as it is until then. */
export async function save(providerId: string, actorId: string, id: string | null, animal: AdoptionAnimalInput): Promise<OwnedListingDto> {
  check(animal)
  const photoHashes = await Promise.all(animal.photos.map(hashOfPhoto))
  const listingId = await db.$transaction(async (tx) => {
    const provider = await tx.petProvider.findUniqueOrThrow({ where: { id: providerId } })
    if (!provider.works.includes('adoption')) throw ApiError.conflict('Add "Animal shelter" to your work first.', 'NOT_A_SHELTER')
    if (!id && (await tx.petAdoptionListing.count({ where: { providerId, status: { in: ['draft', 'open', 'closed'] } } })) >= MAX_LISTINGS) {
      throw ApiError.conflict('You have too many animals here. Close and finish some first.', 'TOO_MANY_LISTINGS')
    }
    if (id) await lockListing(tx, id)
    const row = id ? await tx.petAdoptionListing.findFirst({ where: { id, providerId } }) : await tx.petAdoptionListing.create({ data: { providerId } })
    if (!row) throw ApiError.notFound('Animal')
    if (['adopted', 'removed'].includes(row.status)) throw ApiError.conflict('This listing has ended, so it cannot be changed.', 'LISTING_ENDED')
    const same = await samePhoto(tx, row.id, photoHashes)
    const data = {
      species: animal.species, content: animal, photoHashes, marks: [...marksOf(animal), ...same], hasPhotoMatch: same.length > 0, state: 'review', reason: '', sentAt: new Date(), decidedAt: null, decidedBy: null,
    }
    // `sentAt` changes each time, so an answer to the older words is refused.
    if (row.nextId) await tx.petAdoptionVersion.update({ where: { id: row.nextId }, data })
    else {
      const version = await tx.petAdoptionVersion.create({ data: { ...data, listingId: row.id } })
      await tx.petAdoptionListing.update({ where: { id: row.id }, data: { nextId: version.id } })
    }
    await noteListing(tx, row.id, { actor: 'partner', actorId, from: row.status, to: 'review' })
    return row.id
  })
  return getOwned(providerId, listingId)
}

/** Reserved, free again, closed or open again: no new words, so nobody has to look. */
export async function switchTo(providerId: string, actorId: string, id: string, to: 'open' | 'reserved' | 'closed') {
  await read(id, providerId)
  const by: By = { actor: 'partner', actorId }
  let ended: string[] = []
  await db.$transaction(async (tx) => {
    await lockListing(tx, id)
    const row = await tx.petAdoptionListing.findUniqueOrThrow({ where: { id } })
    const from = row.isReserved && row.status === 'open' ? 'reserved' : row.status
    if (from === to) return
    if (row.approvedId) throw ApiError.conflict('Someone is approved for this animal. Finish that adoption first.', 'APPROVED')
    if (!['open', 'closed'].includes(row.status) || !row.liveId) throw ApiError.conflict('Our team has to look at this listing first.', 'NOT_REVIEWED')
    if (to === 'reserved' && row.status !== 'open') throw ApiError.conflict('Open the listing first.', 'NOT_OPEN')
    if (to === 'closed') ended = await endOpen(tx, id, GONE)
    await tx.petAdoptionListing.update({ where: { id }, data: { status: to === 'closed' ? 'closed' : 'open', isReserved: to === 'reserved' } })
    await noteListing(tx, id, { ...by, from, to })
  })
  for (const one of ended) void closeApplication(one)
  return getOwned(providerId, id)
}

/* ---------- Our team ---------- */

export const reviews = async (): Promise<AdminListingDto[]> => {
  const waiting = await db.petAdoptionVersion.findMany({ where: { state: 'review' }, orderBy: { sentAt: 'asc' }, take: 300 })
  const rows = await db.petAdoptionListing.findMany({ where: { nextId: { in: waiting.map(({ id }) => id) } }, include: listingParts })
  return waiting.flatMap(({ id }) => rows.filter(({ nextId }) => nextId === id)).map(adminListing)
}
export const listForAdmin = async (status?: ListingState): Promise<AdminListingDto[]> =>
  (await db.petAdoptionListing.findMany({ where: status ? { status } : {}, include: listingParts, orderBy: { createdAt: 'desc' }, take: 500 })).map(adminListing)

export async function decide(staffId: string, id: string, answer: DecideListing): Promise<AdminListingDto> {
  await read(id)
  const isApproved = answer.decision === 'approve'
  const reason = answer.decision === 'refuse' ? answer.reason : ''
  await db.$transaction(async (tx) => {
    await lockListing(tx, id)
    const row = await tx.petAdoptionListing.findUniqueOrThrow({ where: { id }, include: { next: true } })
    if (row.nextId !== answer.versionId || row.next?.state !== 'review' || row.next.sentAt.getTime() !== Date.parse(answer.sentAt)) {
      throw ApiError.conflict('This listing was changed or answered since you opened it. Look at it again.', 'CHANGED')
    }
    await tx.petAdoptionVersion.update({ where: { id: answer.versionId }, data: { state: isApproved ? 'approved' : 'refused', reason, decidedAt: new Date(), decidedBy: staffId } })
    if (isApproved) await tx.petAdoptionListing.update({ where: { id }, data: { liveId: answer.versionId, nextId: null, status: row.status === 'draft' ? 'open' : row.status } })
    await noteListing(tx, id, { actor: 'admin', actorId: staffId, from: 'review', to: isApproved ? 'reviewed' : 'refused', note: reason })
  })
  await recordAudit(staffId, `pet-care.adoption.${answer.decision}`, 'pet_adoption_listing', id, { versionId: answer.versionId, reason })
  return adminListing(await read(id))
}

export async function reports(): Promise<ListingReportDto[]> {
  const open = await db.petAdoptionReport.findMany({ where: { closedAt: null }, orderBy: { createdAt: 'asc' }, take: 500 })
  const rows = await db.petAdoptionListing.findMany({ where: { id: { in: [...new Set(open.map(({ listingId }) => listingId))] } }, include: { provider: true, live: true } })
  return rows
    .map((row) => {
      const { name, photos } = animalOf(row.live!)
      return {
        listingId: row.id, animal: name, photo: photos[0] ?? '', status: row.status as ListingState, isHidden: row.hiddenAt !== null, shelter: { name: row.provider.name, phone: row.provider.phone },
        reports: open.filter(({ listingId }) => listingId === row.id).map((one) => ({ id: one.id, reason: one.reason as ReportReason, note: readSealed(one.note), at: one.createdAt.toISOString() })),
      }
    })
    .sort((a, b) => Number(b.isHidden) - Number(a.isHidden) || b.reports.length - a.reports.length)
}

/** Shows the listing again, or takes it away for good. Both close the reports. */
export async function decideReports(staffId: string, id: string, { decision, reason }: DecideReports): Promise<AdminListingDto> {
  await read(id)
  const { adoption } = await getSettings()
  let ended: string[] = []
  await db.$transaction(async (tx) => {
    await lockListing(tx, id)
    const row = await tx.petAdoptionListing.findUniqueOrThrow({ where: { id } })
    const isRemoved = decision === 'remove'
    if (isRemoved && ['adopted', 'removed'].includes(row.status)) throw ApiError.conflict('This listing has ended already.', 'LISTING_ENDED')
    if (isRemoved) {
      ended = await endOpen(tx, id, GONE)
      if (row.nextId) await tx.petAdoptionVersion.update({ where: { id: row.nextId }, data: { state: 'replaced' } })
    } else if (row.hiddenAt && row.approvedId) {
      // Nobody could sign while it was hidden, so the time to sign starts again.
      await tx.petAdoptionApplication.updateMany({ where: { id: row.approvedId, status: 'approved', signedAt: null }, data: { signBy: plusMinutes(new Date(), adoption.signDays * 24 * 60) } })
    }
    await tx.petAdoptionReport.updateMany({ where: { listingId: id, closedAt: null }, data: { closedAt: new Date() } })
    await tx.petAdoptionListing.update({ where: { id }, data: { hiddenAt: null, ...(isRemoved ? { status: 'removed', removeReason: reason, approvedId: null, isReserved: false, nextId: null } : {}) } })
    // The shelter reads the history, so it does not say there what was reported.
    await noteListing(tx, id, { actor: 'admin', actorId: staffId, from: row.hiddenAt ? 'hidden' : row.status, to: isRemoved ? 'removed' : 'checked', note: isRemoved ? reason : '' })
  })
  for (const one of ended) void closeApplication(one)
  await recordAudit(staffId, `pet-care.adoption.report-${decision}`, 'pet_adoption_listing', id, { reason })
  return adminListing(await read(id))
}
