import { FILE_PREFIX, uploadedFileSchema } from '@shared/contracts/files'
import { ApiRequestError, errorSchema } from '@shared/contracts/http'
import { z } from 'zod'
import picker from '../../NativePicker'
import type { User } from '../../auth'
import { photoUrl } from '../../api'

/** Only the Android app can open the camera and the gallery so far. */
export const canPickPhoto = picker !== null

/**
 * Takes or chooses a photo and keeps it on the server. Gives the path to save with the pet or booking, or '' when nothing was picked.
 * `api` sends everything as JSON, so a file goes out from here. Errors can be shown as they are.
 */
export async function pickPhoto(camera: boolean, { token }: Pick<User, 'token'>) {
  const uri = await picker?.photo(camera)
  if (!uri) return ''
  const form = new FormData()
  // React Native reads the file at `uri` itself. The types only know the files of a browser.
  form.append('file', { name: 'pet.jpg', type: 'image/jpeg', uri } as unknown as Blob)
  // api.ts keeps the server's address to itself. The address of a stored photo starts with it.
  const base = photoUrl(FILE_PREFIX).slice(0, -FILE_PREFIX.length)
  const response = await fetch(`${base}/pet-care/pets/photo`, { body: form, headers: { Authorization: `Bearer ${token}` }, method: 'POST' }).catch(
    (error: unknown) => {
      throw new Error('Could not connect. Check your internet and try again.', { cause: error })
    }
  )
  const json: unknown = await response.json().catch(() => undefined)
  const failure = errorSchema.safeParse(json)
  if (failure.success) throw new ApiRequestError(response.status, failure.data.fieldErrors?.file ?? failure.data.message, failure.data.code)
  const saved = z.object({ data: uploadedFileSchema }).safeParse(json)
  if (!saved.success) throw new Error('The photo could not be saved. Please try again.')
  return saved.data.data.path
}
