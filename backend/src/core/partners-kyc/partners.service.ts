import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { Decision } from '@contracts/accounts'
import {
  defaultDocumentLists,
  documentListsSchema,
  rulesFor,
  serviceNames,
  type AdminApplicationDto,
  type AdminApplicationRow,
  type ApplicationInput,
  type DocumentLists,
  type ListApplications,
  type PartnerApplicationDto,
  type PartnerDocumentDto,
  type PartnerProfile,
  type PartnerService,
  type PartnerSignupDto,
  type UploadPartnerDocument,
} from '@contracts/partners'
import { db } from '../../config/database'
import type {
  PartnerApplication,
  PartnerDocument,
  PartnerProfile as ProfileRow,
} from '../../generated/prisma/client'
import { ApiError } from '../../utils/ApiError'
import { recordAudit } from '../audit/audit'
import { storageRoot } from '../media/files'
import {
  askedOf,
  fileLabel,
  formatOfBytes,
  formatOfPath,
  isLocked,
  missingPapers,
  uncheckedPapers,
  offersOf,
  partsOf,
  storedPath,
  uploadProblems,
} from './partner-rules'

/**
 * Papers are private (PAN, bank details, licences), so they are kept beside the public photos, not among them:
 * nothing under <storage>/private has an address. A file leaves only through `fileOf`, after a sign-in.
 */
const privateRoot = path.join(storageRoot, 'private')

/** The place on disk of a stored path. A path that is not one of ours is "not found". */
function placeOf(filePath: string) {
  const names = partsOf(filePath)
  if (!names) throw ApiError.notFound('Document')
  return path.join(privateRoot, ...names)
}

/* ---------- The lists of papers ---------- */

const LISTS = 'document_lists'

export async function documentLists(): Promise<DocumentLists> {
  const row = await db.partnerSetting.findUnique({ where: { key: LISTS } })
  return row ? documentListsSchema.parse(row.value) : defaultDocumentLists
}

export async function saveDocumentLists(value: DocumentLists, staffId: string) {
  await db.partnerSetting.upsert({
    where: { key: LISTS },
    create: { key: LISTS, value, updatedBy: staffId },
    update: { value, updatedBy: staffId },
  })
  await recordAudit(staffId, 'partner.document_lists.update', 'partner_settings', LISTS, value)
  return value
}

/* ---------- The partner ---------- */

const day = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null

const toDocumentDto = (row: PartnerDocument): PartnerDocumentDto => ({
  id: row.id,
  key: row.key,
  fileName: row.fileName,
  fileKind: formatOfPath(row.filePath)?.kind ?? 'image',
  number: row.number,
  expiresOn: day(row.expiresOn),
  status: row.status as PartnerDocumentDto['status'],
  rejectionReason: row.rejectionReason,
  uploadedAt: row.uploadedAt.toISOString(),
})

const toApplicationDto = (row: PartnerApplication): PartnerApplicationDto => ({
  id: row.id,
  service: row.service as PartnerService,
  businessName: row.businessName,
  offers: row.offers,
  about: row.about,
  status: row.status as PartnerApplicationDto['status'],
  rejectionReason: row.rejectionReason,
  submittedAt: row.submittedAt?.toISOString() ?? null,
})

const toProfile = ({ ownerName, email, addressLine, city, state, pincode }: ProfileRow): PartnerProfile => ({
  ownerName, email, addressLine, city, state, pincode,
})

const papersOf = async (accountId: string) =>
  (await db.partnerDocument.findMany({ where: { accountId } })).map(toDocumentDto)

export async function signup(accountId: string): Promise<PartnerSignupDto> {
  const [profile, applications, documents, lists] = await Promise.all([
    db.partnerProfile.findUnique({ where: { accountId } }),
    db.partnerApplication.findMany({ where: { accountId }, orderBy: { createdAt: 'asc' } }),
    papersOf(accountId),
    documentLists(),
  ])
  return { profile: profile && toProfile(profile), applications: applications.map(toApplicationDto), documents, lists }
}

export async function saveProfile(accountId: string, input: PartnerProfile) {
  // An admin approved these details, so they change only through support.
  if (await db.partnerApplication.count({ where: { accountId, status: 'approved' } })) {
    throw ApiError.conflict('Your details are approved. Ask support to change them.', 'ALREADY_APPROVED')
  }
  await db.$transaction([
    db.partnerProfile.upsert({ where: { accountId }, create: { accountId, ...input }, update: input }),
    db.account.updateMany({ where: { id: accountId, name: '' }, data: { name: input.ownerName } }),
  ])
  return signup(accountId)
}

const isOpen = { status: { in: ['draft', 'rejected'] } }

/** Saves what the partner typed about one service. It is not sent yet. */
export async function saveApplication(accountId: string, service: PartnerService, input: ApplicationInput) {
  const { offers, isMissing } = offersOf(service, input.offers)
  if (isMissing) throw ApiError.validation({ offers: 'Choose at least one thing you offer.' })
  if (!(await db.partnerProfile.count({ where: { accountId } }))) {
    throw ApiError.conflict('Fill in your own details first.', 'PROFILE_MISSING')
  }
  const data = { businessName: input.businessName, about: input.about, offers }
  const whose = { accountId_service: { accountId, service } }
  const before = await db.partnerApplication.findUnique({ where: whose })
  if (before && !isOpen.status.in.includes(before.status)) {
    throw ApiError.conflict('This application was already sent.', 'ALREADY_SENT')
  }
  await db.partnerApplication.upsert({ where: whose, create: { accountId, service, ...data }, update: data })
  return signup(accountId)
}

/** Sends one service for approval. Sending what already waits changes nothing, so a second tap is harmless. */
export async function submit(accountId: string, service: PartnerService) {
  const application = await db.partnerApplication.findUnique({ where: { accountId_service: { accountId, service } } })
  if (!application) throw ApiError.notFound('Application')
  if (application.status === 'approved') throw ApiError.conflict('This service is already approved.', 'ALREADY_APPROVED')
  const [lists, papers] = await Promise.all([documentLists(), papersOf(accountId)])
  const missing = missingPapers(lists, service, papers, new Date())
  if (Object.keys(missing).length) throw ApiError.validation(missing)
  await db.partnerApplication.updateMany({
    where: { id: application.id, ...isOpen },
    data: { status: 'pending', rejectionReason: '', submittedAt: new Date(), reviewedBy: null, reviewedAt: null },
  })
  return signup(accountId)
}

/** Keeps a paper. Sending one with the same key again replaces it, and it waits for review again. */
export async function upload(accountId: string, input: UploadPartnerDocument, file: { buffer: Uint8Array; originalname: string }) {
  const rule = askedOf(await documentLists(), input.key)
  if (!rule) throw ApiError.validation({ key: 'This document is not asked for.' })
  const problems = uploadProblems(rule, input, file.buffer, new Date())
  if (Object.keys(problems).length) throw ApiError.validation(problems)

  const whose = { accountId_key: { accountId, key: rule.key } }
  const before = await db.partnerDocument.findUnique({ where: whose })
  if (before && isLocked(toDocumentDto(before), new Date())) {
    throw ApiError.conflict('This document is already approved.', 'ALREADY_APPROVED')
  }
  const filePath = storedPath(accountId, rule.key, file.buffer, formatOfBytes(file.buffer)!.extension)
  const place = placeOf(filePath)
  await mkdir(path.dirname(place), { recursive: true })
  await writeFile(place, file.buffer)
  const data = {
    filePath,
    fileName: fileLabel(file.originalname),
    number: rule.asksNumber ? input.number : '',
    expiresOn: input.expiresOn ? new Date(input.expiresOn) : null,
    status: 'pending',
    rejectionReason: '',
    reviewedBy: null,
    reviewedAt: null,
    uploadedAt: new Date(),
  }
  const row = await db.partnerDocument.upsert({ where: whose, create: { accountId, key: rule.key, ...data }, update: data })
  // A replaced paper is as private as a new one, so its file does not stay behind.
  if (before && before.filePath !== filePath) await rm(placeOf(before.filePath), { force: true }).catch(() => undefined)
  return toDocumentDto(row)
}

/**
 * Where a paper's file is, to send it. With an account it must be theirs: someone else's is "not found",
 * the same answer as for a paper that does not exist.
 */
export async function fileOf(id: string, accountId?: string) {
  const row = await db.partnerDocument.findFirst({ where: { id, accountId } })
  const format = row && formatOfPath(row.filePath)
  if (!format) throw ApiError.notFound('Document')
  return { place: placeOf(row.filePath), contentType: format.contentType }
}

/* ---------- Admin ---------- */

const withPerson = { profile: { include: { account: { select: { phone: true } } } } } as const
type Listed = PartnerApplication & { profile: ProfileRow & { account: { phone: string } } }

const toRow = (row: Listed): AdminApplicationRow => ({
  id: row.id,
  service: row.service as PartnerService,
  businessName: row.businessName,
  ownerName: row.profile.ownerName,
  phone: row.profile.account.phone,
  city: row.profile.city,
  status: row.status as AdminApplicationRow['status'],
  submittedAt: row.submittedAt?.toISOString() ?? null,
})

/** What partners sent, the newest first. A draft is not sent, so no admin sees it. */
export async function listApplications({ status, service, search }: ListApplications) {
  const contains = search ? { contains: search, mode: 'insensitive' as const } : undefined
  const rows = await db.partnerApplication.findMany({
    where: {
      service,
      status: status ?? { not: 'draft' },
      ...(contains
        ? { OR: [{ businessName: contains }, { profile: { ownerName: contains } }, { profile: { account: { phone: contains } } }] }
        : {}),
    },
    include: withPerson,
    orderBy: { submittedAt: 'desc' },
    take: 200,
  })
  return rows.map(toRow)
}

async function findApplication(id: string) {
  const row = await db.partnerApplication.findFirst({ where: { id, status: { not: 'draft' } }, include: withPerson })
  if (!row) throw ApiError.notFound('Application')
  return row
}

async function detail(id: string): Promise<AdminApplicationDto> {
  const row = await findApplication(id)
  const [lists, papers] = await Promise.all([documentLists(), papersOf(row.accountId)])
  return {
    ...toRow(row),
    profile: toProfile(row.profile),
    offers: row.offers,
    about: row.about,
    rejectionReason: row.rejectionReason,
    documents: rulesFor(lists, row.service as PartnerService).map((rule) => ({
      rule,
      document: papers.find(({ key }) => key === rule.key) ?? null,
    })),
  }
}

/** Opening an application shows bank and identity details, so every look is recorded. */
export async function viewApplication(id: string, staffId: string) {
  const found = await detail(id)
  await recordAudit(staffId, 'partner.application.view', 'partner_application', id)
  return found
}

export async function viewFile(id: string, staffId: string) {
  const file = await fileOf(id)
  await recordAudit(staffId, 'partner.document.view', 'partner_document', id)
  return file
}

/**
 * Approves a paper, or rejects it with a reason its owner will see. A refused paper also sends back every
 * application that waits and needs it, so the partner knows what to do.
 * `seenUploadedAt` is the upload the admin looked at: a paper that was sent again since is not answered.
 */
export async function decideDocument(id: string, staffId: string, answer: Decision, seenUploadedAt?: string) {
  const isApproved = answer.decision === 'approve'
  const rejectionReason = isApproved ? '' : answer.reason
  const { count } = await db.partnerDocument.updateMany({
    where: { id, ...(seenUploadedAt ? { uploadedAt: new Date(seenUploadedAt) } : {}) },
    data: { status: isApproved ? 'approved' : 'rejected', rejectionReason, reviewedBy: staffId, reviewedAt: new Date() },
  })
  if (!count) {
    if (!(await db.partnerDocument.count({ where: { id } }))) throw ApiError.notFound('Document')
    throw ApiError.conflict('This document was sent again. Look at the new file first.', 'DOCUMENT_REPLACED')
  }
  const paper = await db.partnerDocument.findUniqueOrThrow({ where: { id } })
  if (!isApproved) {
    const lists = await documentLists()
    const waiting = await db.partnerApplication.findMany({ where: { accountId: paper.accountId, status: 'pending' } })
    for (const application of waiting) {
      const rule = rulesFor(lists, application.service as PartnerService).find(({ key }) => key === paper.key)
      if (!rule?.isRequired) continue
      await db.partnerApplication.update({
        where: { id: application.id },
        data: { status: 'rejected', rejectionReason: `${rule.label}: ${rejectionReason}`, reviewedBy: staffId, reviewedAt: new Date() },
      })
    }
  }
  await recordAudit(staffId, `partner.document.${answer.decision}`, 'partner_document', id, { rejectionReason })
  return toDocumentDto(paper)
}

/**
 * Approves a service, or sends it back with a reason. Papers that still wait are approved with it, unless
 * `papersFirst` is set: then each paper needs its own answer before. The admin panel sets it.
 */
export async function decideApplication(id: string, staffId: string, answer: Decision, { papersFirst = false } = {}) {
  const application = await findApplication(id)
  const service = application.service as PartnerService
  const reviewed = { reviewedBy: staffId, reviewedAt: new Date() }

  if (answer.decision === 'reject') {
    await db.partnerApplication.update({
      where: { id },
      data: { status: 'rejected', rejectionReason: answer.reason, ...reviewed },
    })
  } else if (application.status !== 'approved') {
    if (application.status !== 'pending') {
      throw ApiError.conflict('The partner has not sent it again yet.', 'NOT_PENDING')
    }
    const [lists, papers] = await Promise.all([documentLists(), papersOf(application.accountId)])
    const missing = Object.values(missingPapers(lists, service, papers, new Date()))
    if (missing.length) {
      throw ApiError.conflict(`${serviceNames[service]} cannot be approved yet. ${missing.join(' ')}`, 'DOCUMENTS_MISSING')
    }
    const unchecked = papersFirst ? uncheckedPapers(lists, service, papers) : []
    if (unchecked.length) {
      throw ApiError.conflict(`Look at each paper and approve it first: ${unchecked.join(', ')}.`, 'DOCUMENTS_NOT_CHECKED')
    }
    const keys = rulesFor(lists, service).map(({ key }) => key)
    await db.$transaction([
      db.partnerApplication.update({ where: { id }, data: { status: 'approved', rejectionReason: '', ...reviewed } }),
      db.partnerDocument.updateMany({
        where: { accountId: application.accountId, key: { in: keys }, status: 'pending' },
        data: { status: 'approved', ...reviewed },
      }),
    ])
  }
  await recordAudit(staffId, `partner.application.${answer.decision}`, 'partner_application', id,
    answer.decision === 'reject' ? { reason: answer.reason } : undefined)
  return detail(id)
}
