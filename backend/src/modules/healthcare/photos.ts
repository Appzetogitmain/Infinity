import { saveFile } from '@/core/media/files'
import { ApiError } from '@/utils/ApiError'

/** What the first bytes say the file is. Its name and type can say anything. */
export function photoEnding(bytes: Uint8Array) {
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to))
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return '.jpg'
  if (bytes[0] === 0x89 && text(1, 8) === 'PNG\r\n\x1a\n') return '.png'
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return '.webp'
  return undefined
}

/** Keeps a photo of a clinic or doctor. Everyone can see it, so never use this for a certificate. */
export async function savePhoto(bytes: Uint8Array) {
  const ending = photoEnding(bytes)
  if (!ending) throw ApiError.validation({ file: 'Choose a JPG, PNG or WebP photo.' })
  return saveFile('healthcare', bytes, ending)
}
