import path from 'node:path'
import multer from 'multer'
import { ApiError } from '../utils/ApiError'

/** Accepted file types: extension and MIME type must both match. */
const fileTypes = {
  image: { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' },
  document: { '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png' },
} as const

/** Accepts one file into memory, ready to send to file storage. */
export function uploadSingle(field: string, kind: keyof typeof fileTypes, maxMb = 5) {
  const allowed: Record<string, string> = fileTypes[kind]
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxMb * 1024 * 1024, files: 1, fields: 20, fieldSize: 100 * 1024 },
    fileFilter: (_req, file, done) => {
      if (allowed[path.extname(file.originalname).toLowerCase()] === file.mimetype) done(null, true)
      else done(ApiError.validation({ [field]: `Allowed files: ${Object.keys(allowed).join(', ')}` }))
    },
  }).single(field)
}
