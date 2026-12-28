import {
  CONSENT_VERSION, consentTextFor, coverSchema, isOpenLead, leadStates, nextLeadStates, openLeadStates, type AdminCover, type AdminReferral, type Cover,
  type CoverPage, type CoverState, type DecideCover, type InsurerDto, type LeadState, type PartnerLead, type ReferralDto, type ReferralPreview, type SendReferral,
  type SharedDetails,
} from '@contracts/pet-care/insurance'
import { z } from 'zod'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { pushClosed, pushRequest } from '@/core/notifications/push'
import type { Account, PetInsurancePage, PetInsuranceReferral, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { dateOf, dayOf, plusMinutes } from './days'
import { quietly, tellCustomer } from './notices'
import * as pets from './pets.service'
import { visible } from './providers.service'
import { getSettings } from './settings.service'

/** Information about cover and a consented contact. There is no order, no payment and no advice here. */

const DAY = 24 * 60
type Tx = Prisma.TransactionClient
const time = (at: Date | null) => at?.toISOString() ?? null

/* ---------- The text of a partner ---------- */

/** The name of the company as our team read it. It is kept inside the approved text. */
const approvedNameOf = ({ approved }: PetInsurancePage) => z.object({ name: z.string() }).safeParse(approved).data?.name ?? null
/** What customers read as the name. */
export const shownName = ({ name, insurancePage }: { name: string; insurancePage: PetInsurancePage | null }) => (insurancePage && approvedNameOf(insurancePage)) ?? name

/** A new name of the company has to be read like a new text. */
const stateOf = (row: PetInsurancePage, name: string) => (row.status === 'approved' && approvedNameOf(row) !== name ? 'waiting' : row.status) as CoverState
const pageDto = (row: PetInsurancePage, name: string): CoverPage => ({
  status: stateOf(row, name), latest: coverSchema.parse(row.latest), sentAt: row.sentAt.toISOString(), refusalReason: row.refusalReason,
  approved: row.approved ? coverSchema.parse(row.approved) : null, approvedAt: time(row.approvedAt),
})

export async function getPage(providerId: string) {
  const row = await db.petInsurancePage.findUnique({ where: { providerId }, include: { provider: true } })
  return row && pageDto(row, row.provider.name)
}

/** The approved text stays public until our team has read the new one. */
export async function sendPage(providerId: string, input: Cover) {
  if (!(await db.petProvider.count({ where: { id: providerId, works: { has: 'insurance' } } }))) throw ApiError.conflict('Only an insurance company writes this page.', 'NOT_AN_INSURER')
  const data = { latest: input, sentAt: new Date(), status: 'waiting', refusalReason: '' }
  await db.petInsurancePage.upsert({ where: { providerId }, create: { providerId, ...data }, update: data })
  return getPage(providerId)
}

/* ---------- What customers see ---------- */

const authorised = () => ({ ...visible(), works: { has: 'insurance' }, insurancePage: { approvedAt: { not: null } } }) satisfies Prisma.PetProviderWhereInput
const withPage = { insurancePage: true } as const
type Insurer = Prisma.PetProviderGetPayload<{ include: typeof withPage }>

/** Only what our team has read. The words and the picture of the business itself are not, so they are not here. */
const insurerDto = ({ id, name, registrationNumber, registrationUntil, isAccepting, pausedAt, insurancePage }: Insurer): InsurerDto => ({
  id, name: shownName({ name, insurancePage }), licence: { number: registrationNumber, validUntil: dayOf(registrationUntil)! }, cover: coverSchema.parse(insurancePage!.approved),
  isAvailable: isAccepting && !pausedAt,
})

/** By name, so that none is put before another. */
export async function listInsurers() {
  const rows = await db.petProvider.findMany({ where: authorised(), include: withPage, take: 200 })
  return rows.map(insurerDto).sort((a, b) => a.name.localeCompare(b.name))
}

/** A paused one can still be opened, to show its contact. One without a valid licence cannot. */
async function insurer(client: Tx, id: string) {
  const row = await client.petProvider.findFirst({ where: { ...authorised(), pausedAt: undefined, id }, include: withPage })
  if (!row) throw ApiError.notFound('Insurance company')
  return insurerDto(row)
}
export const getInsurer = (id: string) => insurer(db, id)

/** Exactly what the partner would get now. */
async function detailsOf(customer: Account, petId: string): Promise<SharedDetails> {
  const { name, species, breed, birthDate, sex } = await pets.get(customer.id, petId)
  return { petName: name, species, breed, birthDate, sex, ownerName: customer.name, ownerPhone: customer.phone }
}
const openKeyOf = (customerId: string, petId: string, providerId: string) => [customerId, petId, providerId].join(':')

export async function preview(customer: Account, providerId: string, petId: string): Promise<ReferralPreview> {
  const [{ name, isAvailable, cover }, shared, open] = await Promise.all([
    getInsurer(providerId), detailsOf(customer, petId), db.petInsuranceReferral.findUnique({ where: { openKey: openKeyOf(customer.id, petId, providerId) } }),
  ])
  return { shared, consentText: consentTextFor(name), isAvailable, isCovered: cover.species.includes(shared.species), openReferralId: open?.id ?? null }
}

/* ---------- The referral, for its owner ---------- */

const referralParts = { pet: true, provider: { include: withPage } } as const
type ReferralRow = Prisma.PetInsuranceReferralGetPayload<{ include: typeof referralParts }>

const sharedOf = (row: PetInsuranceReferral): SharedDetails | null =>
  row.wipedAt
    ? null
    : {
        petName: row.petName, species: row.species as SharedDetails['species'], breed: row.breed, birthDate: dayOf(row.birthDate), sex: row.sex as SharedDetails['sex'],
        ownerName: row.ownerName, ownerPhone: row.ownerPhone,
      }
const leadOf = (row: PetInsuranceReferral) => ({
  id: row.id, status: row.status as LeadState, createdAt: row.createdAt.toISOString(), shared: sharedOf(row), withdrawnAt: time(row.withdrawnAt), partnerDeletedAt: time(row.partnerDeletedAt),
})

function referralDto(row: ReferralRow): ReferralDto {
  const { pet, provider, consentText, consentVersion } = row
  const { supportPhone, claimsPhone, claimsEmail, website } = coverSchema.parse(provider.insurancePage!.approved)
  return {
    ...leadOf(row), consentText, consentVersion, pet: { id: pet.id, name: pet.name, photo: pet.photo },
    partner: { id: provider.id, name: shownName(provider), supportPhone, claimsPhone, claimsEmail, website },
  }
}

export const listReferrals = async (customerId: string) =>
  (await db.petInsuranceReferral.findMany({ where: { customerId }, include: referralParts, orderBy: { createdAt: 'desc' }, take: 100 })).map(referralDto)

export async function getReferral(customerId: string, id: string) {
  const row = await db.petInsuranceReferral.findFirst({ where: { id, customerId }, include: referralParts })
  if (!row) throw ApiError.notFound('Request')
  return referralDto(row)
}

const isSame = (a: SharedDetails, b: SharedDetails) => (Object.keys(a) as (keyof SharedDetails)[]).every((key) => a[key] === b[key])

/** Sent twice, after a bad network, it answers with the one that is open. */
export async function sendReferral(customer: Account, { providerId, petId, shared, consentText }: SendReferral): Promise<ReferralDto> {
  const now = await detailsOf(customer, petId)
  const { id, isNew } = await db.$transaction(async (tx) => {
    // One referral of a partner at a time, so a second tap finds the first one.
    await tx.$queryRaw`SELECT id FROM pet_providers WHERE id = ${providerId}::uuid FOR UPDATE`
    const openKey = openKeyOf(customer.id, petId, providerId)
    const open = await tx.petInsuranceReferral.findUnique({ where: { openKey } })
    if (open) return { id: open.id, isNew: false }
    const { name, isAvailable, cover } = await insurer(tx, providerId)
    if (!isAvailable) throw ApiError.conflict(`${name} takes no requests here now. Please contact them yourself.`, 'NOT_AVAILABLE')
    if (!cover.species.includes(now.species)) throw ApiError.validation({ petId: `${name} does not insure this kind of animal.` })
    if (!isSame(now, shared) || consentText !== consentTextFor(name)) throw ApiError.conflict('The details have changed. Please read them again before you agree.', 'DETAILS_CHANGED')
    const { birthDate, ...details } = now
    const row = await tx.petInsuranceReferral.create({
      data: { ...details, birthDate: dateOf(birthDate), providerId, petId, customerId: customer.id, openKey, consentText, consentVersion: CONSENT_VERSION, consentAt: new Date() },
    })
    return { id: row.id, isNew: true }
  })
  if (isNew) void tellLead(id)
  return getReferral(customer.id, id)
}

/** Nothing about the person stays here. The words of the consent have no personal data. */
const wiped = () => ({ petName: '', species: '', breed: '', birthDate: null, sex: '', ownerName: '', ownerPhone: '', wipedAt: new Date(), openKey: null })

/** Also after the partner closed it, because it still has the details. */
export async function withdraw(customerId: string, id: string) {
  const { partner } = await getReferral(customerId, id)
  const { count } = await db.petInsuranceReferral.updateMany({
    where: { id, customerId, status: { in: leadStates.filter((status) => status !== 'withdrawn') } }, data: { ...wiped(), status: 'withdrawn', withdrawnAt: new Date() },
  })
  if (count) void closeLead(id, partner.id)
  return getReferral(customerId, id)
}

/* ---------- The referral, for the partner ---------- */

const partnerLead = (row: PetInsuranceReferral): PartnerLead => ({ ...leadOf(row), consentText: row.consentText })
/** What still has to be done comes first, so that a deletion is never pushed out by newer leads. */
export async function listLeads(providerId: string) {
  const list = (where: Prisma.PetInsuranceReferralWhereInput) => db.petInsuranceReferral.findMany({ where: { providerId, ...where }, orderBy: { createdAt: 'desc' }, take: 300 })
  const [toDelete, open, ended] = await Promise.all([
    list({ status: 'withdrawn', partnerDeletedAt: null }), list({ status: { in: [...openLeadStates] } }), list({ OR: [{ status: 'closed' }, { partnerDeletedAt: { not: null } }] }),
  ])
  return [...toDelete, ...open, ...ended].map(partnerLead)
}
export async function getLead(providerId: string, id: string) {
  const row = await db.petInsuranceReferral.findFirst({ where: { id, providerId } })
  if (!row) throw ApiError.notFound('Lead')
  return partnerLead(row)
}

const leadNews: Partial<Record<LeadState, readonly [title: string, body: string]>> = {
  received: ['Your insurance request has arrived', 'The insurance partner will call you.'], closed: ['Your insurance request is closed', 'Open the app to see it.'],
}
export async function setLeadStatus(providerId: string, id: string, to: LeadState) {
  const { status } = await getLead(providerId, id)
  if (status === to) return getLead(providerId, id)
  const from = leadStates.filter((one) => nextLeadStates[one].includes(to))
  // A withdrawal at the same moment wins: its status is not among these.
  const { count } = await db.petInsuranceReferral.updateMany({ where: { id, providerId, status: { in: from } }, data: { status: to, ...(isOpenLead(to) ? {} : { openKey: null }) } })
  if (!count) throw ApiError.conflict(status === 'withdrawn' ? 'The owner has withdrawn the consent. Please delete this lead.' : 'This cannot be done now.', 'INVALID_TRANSITION')
  if (to === 'received') void closeLead(id, providerId)
  const news = leadNews[to]
  if (news) quietly(async () => tellCustomer((await db.petInsuranceReferral.findUniqueOrThrow({ where: { id } })).customerId, id, ...news))
  return getLead(providerId, id)
}

export async function confirmDeleted(providerId: string, id: string) {
  const { status, partnerDeletedAt } = await getLead(providerId, id)
  if (status !== 'withdrawn') throw ApiError.conflict('The owner has not withdrawn the consent.', 'NOT_WITHDRAWN')
  if (!partnerDeletedAt) await db.petInsuranceReferral.updateMany({ where: { id, providerId, partnerDeletedAt: null }, data: { partnerDeletedAt: new Date() } })
  return getLead(providerId, id)
}

/** Without a name: it shows on a locked phone. */
const tellLead = (id: string) =>
  pushRequest(async () => {
    const row = await db.petInsuranceReferral.findUniqueOrThrow({ where: { id }, include: { provider: true } })
    if (row.status !== 'sent') return null
    return {
      to: [row.provider.ownerId],
      request: {
        key: id, title: 'New insurance contact', amountPaise: 0, line1: 'A pet owner asks you to call.', line2: 'There is no payment here.',
        accept: { path: `/pet-care/partner/providers/${row.providerId}/insurance-leads/${id}/status`, body: { status: 'received' } },
      },
    }
  })
const closeLead = (id: string, providerId: string) =>
  pushClosed(id, async () => {
    const row = await db.petProvider.findUnique({ where: { id: providerId } })
    return row ? [row.ownerId] : []
  })

/* ---------- Admin ---------- */

const adminPage = (row: PetInsurancePage & { provider: Insurer }, shown: readonly string[]): AdminCover => {
  const { id, name, phone, registrationNumber, registrationUntil } = row.provider
  return { ...pageDto(row, name), approvedName: approvedNameOf(row), provider: { id, name, phone, registrationNumber, registrationUntil: dayOf(registrationUntil) }, isShown: shown.includes(id) }
}
export async function listPages() {
  const [rows, shown] = await Promise.all([
    db.petInsurancePage.findMany({ include: { provider: { include: withPage } }, orderBy: { sentAt: 'desc' }, take: 500 }), db.petProvider.findMany({ where: authorised(), select: { id: true } }),
  ])
  return rows.map((row) => adminPage(row, shown.map(({ id }) => id)))
}

export const countWaiting = async () =>
  (await db.petInsurancePage.findMany({ where: { status: { in: ['waiting', 'approved'] } }, include: { provider: true }, take: 1000 })).filter((row) => stateOf(row, row.provider.name) === 'waiting').length

/** Approves the text and the name that the admin read, or refuses it with a reason. The text customers see now is not touched by a refusal. */
export async function decidePage(staffId: string, providerId: string, answer: DecideCover) {
  const { name } = answer
  const page = await db.petInsurancePage.findUnique({ where: { providerId } })
  if (!page) throw ApiError.notFound('Text')
  const changed = ApiError.conflict('This text or the name was changed or answered since you opened it. Look at it again.', 'CHANGED')
  if (page.sentAt.toISOString() !== answer.sentAt || stateOf(page, name) !== 'waiting') throw changed
  const isApproved = answer.decision === 'approve'
  const reason = answer.decision === 'reject' ? answer.reason : ''
  const { count } = await db.petInsurancePage.updateMany({
    where: { providerId, status: page.status, sentAt: page.sentAt, provider: { name } },
    data: isApproved ? { status: 'approved', refusalReason: '', approved: { ...coverSchema.parse(page.latest), name }, approvedAt: new Date() } : { status: 'refused', refusalReason: reason },
  })
  // A text that came in between has another time, and a new name is another name, so neither can be approved unread.
  if (!count) throw changed
  await recordAudit(staffId, `pet-care.insurance.${answer.decision}`, 'pet_provider', providerId, { reason, name })
  return (await listPages()).find(({ provider }) => provider.id === providerId)
}

/** Neither the owner nor what was shared. */
export async function listForAdmin(): Promise<AdminReferral[]> {
  const rows = await db.petInsuranceReferral.findMany({ include: { pet: true, provider: true }, orderBy: { createdAt: 'desc' }, take: 1000 })
  return rows.map(({ id, status, pet, provider, createdAt, withdrawnAt, partnerDeletedAt }) => ({
    id, status: status as LeadState, petName: pet.name, partner: { id: provider.id, name: provider.name, phone: provider.phone }, createdAt: createdAt.toISOString(), withdrawnAt: time(withdrawnAt),
    partnerDeletedAt: time(partnerDeletedAt),
  }))
}

/* ---------- Time limits ---------- */

/** Runs in the worker. An open one ends too: without the details nobody can work on it. */
export async function deleteOldLeads() {
  const { insurance } = await getSettings()
  const oldest = plusMinutes(new Date(), -insurance.keepLeadDays * DAY)
  await db.petInsuranceReferral.updateMany({ where: { wipedAt: null, createdAt: { lt: oldest } }, data: { ...wiped(), status: 'closed' } })
}
