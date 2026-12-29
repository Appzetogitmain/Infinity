import { createHash } from 'node:crypto'
import {
  documentScopes,
  numberProblem,
  rulesFor,
  serviceOffers,
  type DocumentLists,
  type DocumentRule,
  type PartnerService,
  type UploadPartnerDocument,
} from '@contracts/partners'

/** The rules of a partner's sign-up that need no database. */

/** The first bytes of each file we keep. The name and the type a sender gives can say anything; the bytes cannot. */
const formats = [
  { kind: 'pdf', extension: '.pdf', contentType: 'application/pdf', start: [0x25, 0x50, 0x44, 0x46, 0x2d] },
  { kind: 'image', extension: '.jpg', contentType: 'image/jpeg', start: [0xff, 0xd8, 0xff] },
  { kind: 'image', extension: '.png', contentType: 'image/png', start: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
] as const satisfies { kind: 'image' | 'pdf'; extension: string; contentType: string; start: number[] }[]

/** What the file really is, or undefined when it is none of the kinds we keep. */
export const formatOfBytes = (bytes: Uint8Array) =>
  formats.find(({ start }) => start.every((byte, index) => bytes[index] === byte))

/** The same for a stored file: its ending was made by us from its bytes. */
export const formatOfPath = (filePath: string) => formats.find(({ extension }) => filePath.endsWith(extension))

const FOLDER = 'partner-documents'
const part = /^[a-z0-9][a-z0-9_.-]*$/i

/**
 * Where a paper is kept under <storage>/private. Nothing the sender typed is in it: the account is an id, the key is
 * one of the admin's list and the name is made from the bytes.
 */
export const storedPath = (accountId: string, key: string, bytes: Uint8Array, extension: string) =>
  [FOLDER, accountId, key, createHash('sha256').update(bytes).digest('hex').slice(0, 32) + extension].join('/')

/** The folders and the name of a stored path, or undefined when the path is not one of ours. */
export function partsOf(filePath: string) {
  const names = filePath.split('/')
  const isOurs = names.length === 4 && names[0] === FOLDER && names.every((name) => part.test(name) && !name.includes('..'))
  return isOurs ? names : undefined
}

/** The sender's file name, made safe to show: no folders, no control characters, not too long. */
export const fileLabel = (name: string) =>
  (name.split(/[\\/]/).pop() ?? '').replace(/\p{Cc}/gu, '').trim().slice(0, 120) || 'document'

/** India is always 5:30 ahead of UTC. */
const indianDate = (at: Date) => new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 10)

/** A paper is valid up to and including its last day, in Indian time. `expiresOn` is "2027-03-31". */
export const hasExpired = (expiresOn: string, now: Date) => expiresOn < indianDate(now)

/** A paper that is approved and still good for a month is not replaced: nobody checked the new file. */
export function isLocked(document: { status: string; expiresOn: string | null }, now: Date) {
  if (document.status !== 'approved') return false
  return !document.expiresOn || !hasExpired(document.expiresOn, new Date(now.getTime() + 30 * 86_400_000))
}

/** What the lists ask for one paper. Undefined when no list asks for it. */
export function askedOf(lists: DocumentLists, key: string) {
  const rules = documentScopes.flatMap((scope) => (lists[scope] ?? []).filter((rule) => rule.key === key))
  const [first] = rules
  if (!first) return undefined
  return {
    ...first,
    asksNumber: rules.some((rule) => rule.asksNumber),
    asksExpiry: rules.some((rule) => rule.asksExpiry),
    photoOnly: rules.every((rule) => rule.photoOnly),
  }
}

/** What is wrong with the file or the words sent with it, by field. Empty when nothing is. */
export function uploadProblems(
  rule: DocumentRule,
  { number, expiresOn }: Pick<UploadPartnerDocument, 'number' | 'expiresOn'>,
  bytes: Uint8Array,
  now: Date
): Record<string, string> {
  const problems: Record<string, string> = {}
  const format = formatOfBytes(bytes)
  if (!format || (rule.photoOnly && format.kind !== 'image')) {
    problems.file = rule.photoOnly ? 'Send a JPG or PNG photo.' : 'Send a JPG or PNG photo, or a PDF.'
  }
  const wrongNumber = numberProblem(rule.key, number)
  if (rule.asksNumber && !number) problems.number = `Enter the ${rule.numberLabel || `${rule.label} number`}.`
  else if (wrongNumber) problems.number = wrongNumber
  if (rule.asksExpiry && !expiresOn) problems.expiresOn = 'Enter the last day it is valid.'
  else if (expiresOn && hasExpired(expiresOn, now)) problems.expiresOn = 'This document has expired.'
  return problems
}

type Sent = { key: string; status: string; expiresOn: string | null }

/** The required papers of a service that are missing, refused or out of date, by key. Empty: it can be sent. */
export function missingPapers(lists: DocumentLists, service: PartnerService, sent: Sent[], now: Date) {
  const problems: Record<string, string> = {}
  for (const rule of rulesFor(lists, service)) {
    if (!rule.isRequired) continue
    const paper = sent.find((one) => one.key === rule.key)
    if (!paper) problems[rule.key] = `Upload your ${rule.label}.`
    else if (paper.status === 'rejected') problems[rule.key] = `Upload your ${rule.label} again.`
    else if (paper.expiresOn && hasExpired(paper.expiresOn, now)) problems[rule.key] = `Your ${rule.label} has expired.`
  }
  return problems
}

/** The papers of a service that nobody has answered yet, by name. */
export const uncheckedPapers = (lists: DocumentLists, service: PartnerService, sent: Pick<Sent, 'key' | 'status'>[]) =>
  rulesFor(lists, service)
    .filter((rule) => sent.some(({ key, status }) => key === rule.key && status === 'pending'))
    .map(({ label }) => label)

/** The offers that exist for this service, and whether the partner still has to tick one. */
export function offersOf(service: PartnerService, ticked: string[]) {
  const known = serviceOffers[service] ?? []
  const offers = known.filter((offer) => ticked.includes(offer))
  return { offers, isMissing: known.length > 0 && offers.length === 0 }
}
