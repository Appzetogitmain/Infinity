import { createHash } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { NextFunction, Response } from 'express'
import { uploadedFileSchema } from '@contracts/files'
import { placeOf as publicPlaceOf, saveFile, storageRoot } from '@/core/media/files'
import { ApiError } from '@/utils/ApiError'

/** The first bytes of each file we keep. The name and the type a sender gives can say anything; the bytes cannot. */
const formats = [
  { extension: '.jpg', contentType: 'image/jpeg', at: 0, start: 'ffd8ff' },
  { extension: '.png', contentType: 'image/png', at: 0, start: '89504e470d0a1a0a' },
  { extension: '.webp', contentType: 'image/webp', at: 8, start: '57454250' },
  { extension: '.pdf', contentType: 'application/pdf', at: 0, start: '255044462d' },
] as const

/** What the file really is, or undefined when it is none of the kinds we keep. */
export const formatOfBytes = (bytes: Buffer) => formats.find(({ at, start }) => bytes.toString('hex', at, at + start.length / 2) === start)

type Upload = { buffer: Buffer; originalname: string } | undefined

/** A photo everyone may see, such as the front of a clinic. `folder` says what it is for. */
export async function savePhoto(folder: 'pets' | 'providers', file: Upload) {
  if (!file) throw ApiError.validation({ file: 'Choose a photo.' })
  const format = formatOfBytes(file.buffer)
  if (!format || format.extension === '.pdf') throw ApiError.validation({ file: 'Choose a JPG, PNG or WebP photo.' })
  return uploadedFileSchema.parse({ path: await saveFile(`pet-care/${folder}`, file.buffer, format.extension) })
}

/* ---------- Private papers ---------- */

/** Beside the public photos, not among them: nothing in here has an address. A paper is only read after a sign-in. */
const privateRoot = path.join(storageRoot, 'private')
const ours = /^pet-care\/(?:providers|pets|shoots)\/[0-9a-f-]{36}\/[a-z_]+\/[0-9a-f]{32}\.(jpg|png|pdf)$/

export function placeOf(filePath: string) {
  if (!ours.test(filePath)) throw ApiError.notFound('Document')
  return path.join(privateRoot, ...filePath.split('/'))
}

/** The sender's file name, made safe to show: no folders, no control characters, not too long. */
export const fileLabel = (name: string) => (name.split(/[\\/]/).pop() ?? '').replace(/\p{Cc}/gu, '').trim().slice(0, 120) || 'document'

/** Keeps a paper of a partner, or of a pet. Nothing the sender typed is in its path. Returns what the database stores. */
export async function savePaper(id: string, kind: string, file: Upload, whose: 'providers' | 'pets' | 'shoots' = 'providers') {
  if (!file) throw ApiError.validation({ file: 'Choose a file.' })
  const format = formatOfBytes(file.buffer)
  if (!format || format.extension === '.webp') throw ApiError.validation({ file: 'Choose a JPG or PNG photo or a PDF.' })
  const name = createHash('sha256').update(file.buffer).digest('hex').slice(0, 32) + format.extension
  const filePath = [`pet-care/${whose}`, id, kind, name].join('/')
  const place = placeOf(filePath)
  await mkdir(path.dirname(place), { recursive: true })
  await writeFile(place, file.buffer)
  return { filePath, fileName: fileLabel(file.originalname) }
}

/** Streams a private paper. Nothing on the way may keep a copy. */
export function sendPaper(res: Response, next: NextFunction, filePath: string) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Content-Disposition', 'inline')
  res.type(contentTypeOf(filePath))
  // dotfiles: the storage folder itself may be under a folder that starts with a dot. Our own names never do.
  res.sendFile(placeOf(filePath), { cacheControl: false, dotfiles: 'allow' }, (error) => {
    if (error && !res.headersSent) next(ApiError.notFound('Document'))
  })
}

/** A file that is missing already is no problem. */
export const removePaper = (filePath: string) => rm(placeOf(filePath), { force: true }).catch(() => undefined)

export const contentTypeOf = (filePath: string) => formats.find(({ extension }) => filePath.endsWith(extension))!.contentType

/* ---------- Photos of a session ---------- */

/** A photo only the people of one session may open. Returns its private path. */
export async function savePrivatePhoto(orderId: string, kind: 'preview' | 'final', file: Upload) {
  const format = file && formatOfBytes(file.buffer)
  if (format?.extension !== '.jpg' && format?.extension !== '.png') throw ApiError.validation({ file: 'Choose a JPG or PNG photo.' })
  return (await savePaper(orderId, kind, file, 'shoots')).filePath
}

/** Copies a private photo to where everyone may see it. The owner has allowed that before. */
export async function publishPhoto(filePath: string) {
  const bytes = await readFile(placeOf(filePath)).catch(() => {
    throw ApiError.notFound('Photo')
  })
  return saveFile('pet-care/shoots', bytes, path.extname(filePath))
}
/** Takes that copy away again. */
export async function unpublishPhoto(publicPath: string) {
  const place = publicPath.startsWith('/files/public/pet-care/shoots/') ? publicPlaceOf(publicPath) : undefined
  if (place) await rm(place, { force: true }).catch(() => undefined)
}
