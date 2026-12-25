import path from 'node:path'
import multer from 'multer'
import { ApiError } from '../utils/ApiError'

/** Accepted file types: extension and MIME type must both match. */
const fileTypes = {
  image: { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' },
  document: { '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png' },
  // Browsers do not agree on the MIME type of sounds. Check the first bytes too, as core/media/sounds.ts does.
  audio: {
    '.mp3': ['audio/mpeg', 'audio/mp3'],
    '.wav': ['audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave'],
    '.ogg': ['audio/ogg', 'application/ogg'],
    '.m4a': ['audio/mp4', 'audio/x-m4a', 'audio/m4a'],
  },
}

/** Accepts one file into memory, ready to send to file storage. */
export function uploadSingle(field: string, kind: keyof typeof fileTypes, maxMb = 5) {
  const allowed: Record<string, string | string[]> = fileTypes[kind]
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxMb * 1024 * 1024, files: 1, fields: 20, fieldSize: 100 * 1024 },
    fileFilter: (_req, file, done) => {
      const types = [allowed[path.extname(file.originalname).toLowerCase()] ?? []].flat()
      if (types.includes(file.mimetype)) done(null, true)
      else done(ApiError.validation({ [field]: `Allowed files: ${Object.keys(allowed).join(', ')}` }))
    },
  }).single(field)
}
