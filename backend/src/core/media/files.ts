import { createHash } from 'node:crypto'
import { mkdir, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { Router } from 'express'
import { z } from 'zod'
import { FILE_PREFIX } from '@contracts/files'
import { env } from '../../config/env'
import { uploadSingle } from '../../middleware/upload'
import { ApiError } from '../../utils/ApiError'
import { parse } from '../../utils/parse'
import { requireStaff } from '../auth/auth.routes'

/**
 * Photos kept on this server.
 *
 * A file lives in <storage>/public/<folder>/<name> and is served at /api/v1/files/public/<folder>/<name>.
 * The database stores only the path "/files/public/<folder>/<name>"; each app puts the address of the API in front.
 * The name is made from the file's own bytes, so the same photo is stored once and can be cached for a long time.
 */
export const storageRoot = path.resolve(env.STORAGE_ROOT ?? 'storage')
const publicRoot = path.join(storageRoot, 'public')

const part = /^[a-z0-9][a-z0-9_.-]*$/i
const folderSchema = z
  .string()
  .max(80)
  .refine((folder) => folder.split('/').every((name) => part.test(name) && !name.includes('..')), 'Use letters, numbers and dashes.')

/** The place on disk of a stored path, or undefined when the path is not one of ours. */
export function placeOf(filePath: string) {
  if (!filePath.startsWith(FILE_PREFIX)) return undefined
  const names = filePath.slice(FILE_PREFIX.length).split('/')
  if (!names.every((name) => part.test(name) && !name.includes('..'))) return undefined
  return path.join(publicRoot, ...names)
}

export const hasFile = async (filePath: string) => {
  const place = placeOf(filePath)
  return place !== undefined && (await stat(place).then((found) => found.isFile(), () => false))
}

/** Keeps a file under its own path, such as one copied from another system. Returns the path to store. */
export async function keepFile(filePath: string, bytes: Uint8Array) {
  const place = placeOf(filePath)
  if (!place) throw new Error(`Not a storage path: ${filePath}`)
  await mkdir(path.dirname(place), { recursive: true })
  await writeFile(place, bytes)
  return filePath
}

/** Stores an uploaded file. `folder` says what it is for, such as "food/items". */
export function saveFile(folder: string, bytes: Uint8Array, extension: string) {
  const name = createHash('sha256').update(bytes).digest('hex').slice(0, 32)
  return keepFile(`${FILE_PREFIX}${parse(folderSchema, folder)}/${name}${extension.toLowerCase()}`, bytes)
}

/** Mounted at /api/v1/files. Reading a public file needs no login. */
export const fileRoutes = Router()
  .get('/public/*name', (req, res, next) => {
    const names = (req.params as { name: string[] | string }).name
    const place = placeOf(FILE_PREFIX + (Array.isArray(names) ? names.join('/') : names))
    if (!place) return next()
    // The admin panel and the apps are on other addresses than the API.
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
    res.sendFile(place, { immutable: true, maxAge: '365d' }, (error) => {
      if (error && !res.headersSent) next()
    })
  })
  /** An admin adds a photo: one file in the field "file", and what it is for in "folder". */
  .post('/', requireStaff('admin'), uploadSingle('file', 'image'), async (req, res) => {
    if (!req.file) throw ApiError.validation({ file: 'Choose a photo.' })
    const { folder } = parse(z.object({ folder: folderSchema }), req.body)
    const filePath = await saveFile(folder, req.file.buffer, path.extname(req.file.originalname))
    res.status(201).json({ success: true, data: { path: filePath } })
  })
