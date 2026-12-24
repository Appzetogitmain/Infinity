import { createHash } from 'node:crypto'
import type { DocumentFileKind, DocumentOwnerKind, DocumentTypeDto, UploadDocument } from '@contracts/food/documents'

/** Whose papers: a restaurant by its id, or a driver by their account id. */
export type Owner = { kind: DocumentOwnerKind; id: string }

/** The first bytes of each file we keep. The name and the type a sender gives can say anything; the bytes cannot. */
const formats = [
  { kind: 'pdf', extension: '.pdf', contentType: 'application/pdf', start: [0x25, 0x50, 0x44, 0x46, 0x2d] },
  { kind: 'image', extension: '.jpg', contentType: 'image/jpeg', start: [0xff, 0xd8, 0xff] },
  { kind: 'image', extension: '.png', contentType: 'image/png', start: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
] as const satisfies { kind: DocumentFileKind; extension: string; contentType: string; start: number[] }[]

/** What the file really is, or undefined when it is none of the kinds we keep. */
export const formatOfBytes = (bytes: Uint8Array) =>
  formats.find(({ start }) => start.every((byte, index) => bytes[index] === byte))

/** The same for a stored file: its ending was made by us from its bytes. */
export const formatOfPath = (filePath: string) => formats.find(({ extension }) => filePath.endsWith(extension))

const words: Record<DocumentFileKind, string> = { image: 'a JPG or PNG photo', pdf: 'a PDF' }
/** "a JPG or PNG photo or a PDF", for the message when the wrong kind of file is sent. */
export const kindWords = (kinds: string[]) =>
  (Object.keys(words) as DocumentFileKind[])
    .filter((kind) => kinds.includes(kind))
    .map((kind) => words[kind])
    .join(' or ')

/** What the admin asks for beside the file and the sender left out, by field. Empty when nothing is missing. */
export function missingDetails(
  type: Pick<DocumentTypeDto, 'name' | 'numberLabel' | 'askNumber' | 'askExpiry'>,
  { number, expiresOn }: Pick<UploadDocument, 'number' | 'expiresOn'>
): Record<string, string> {
  return {
    ...(type.askNumber && !number ? { number: `Enter the ${type.numberLabel || `${type.name} number`}.` } : {}),
    ...(type.askExpiry && !expiresOn ? { expiresOn: 'Enter the last day it is valid.' } : {}),
  }
}

const FOLDER = 'food-documents'
const part = /^[a-z0-9][a-z0-9_.-]*$/i

/**
 * Where a paper is kept under <storage>/private. Nothing the sender typed is in it: the folders are ids and the name
 * is made from the bytes. Each type has its own folder, so replacing one paper never removes the file of another.
 */
export const storedPath = (owner: Owner, typeId: string, bytes: Uint8Array, extension: string) =>
  [FOLDER, owner.kind, owner.id, typeId, createHash('sha256').update(bytes).digest('hex').slice(0, 32) + extension].join('/')

/** The folders and the name of a stored path, or undefined when the path is not one of ours. */
export function partsOf(filePath: string) {
  const names = filePath.split('/')
  const isOurs = names.length === 5 && names[0] === FOLDER && names.every((name) => part.test(name) && !name.includes('..'))
  return isOurs ? names : undefined
}

/** The sender's file name, made safe to show: no folders, no control characters, not too long. */
export const fileLabel = (name: string) =>
  (name.split(/[\\/]/).pop() ?? '').replace(/\p{Cc}/gu, '').trim().slice(0, 120) || 'document'

/** India is always 5:30 ahead of UTC. */
const indianDate = (at: Date) => new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 10)

/** A paper is valid up to and including its last day, in Indian time. `expiresOn` is "2027-03-31". */
export const hasExpired = (expiresOn: string, now: Date) => expiresOn < indianDate(now)
