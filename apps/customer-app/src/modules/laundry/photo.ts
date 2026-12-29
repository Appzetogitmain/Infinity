import { FILE_PREFIX, uploadedFileSchema } from '@shared/contracts/files'
import { ApiRequestError, errorSchema } from '@shared/contracts/http'
import { z } from 'zod'
import picker from '../../NativePicker'
import type { User } from '../../auth'
import { photoUrl } from '../../api'

/** Only the Android app can open the camera and the gallery so far. */
export const canPickPhoto = picker !== null

/** api.ts keeps the server's address to itself. The address of a stored photo starts with it. */
const apiBase = () => photoUrl(FILE_PREFIX).slice(0, -FILE_PREFIX.length)
const answerSchema = z.object({ data: uploadedFileSchema })

/** Takes or chooses a photo and keeps it on the server. Gives the path to save with the order, or '' when nothing was picked. */
export async function pickPhoto(camera: boolean, { token }: Pick<User, 'token'>) {
  const uri = (await picker?.photo(camera)) ?? ''
  if (!uri) return ''
  const form = new FormData()
  // React Native reads the file at `uri` itself. The types only know the files of a browser.
  form.append('file', { name: 'photo.jpg', type: 'image/jpeg', uri } as unknown as Blob)
  const response = await fetch(`${apiBase()}/laundry/photos`, { body: form, headers: { Authorization: `Bearer ${token}` }, method: 'POST' }).catch((error: unknown) => {
    throw new Error('Could not connect. Check your internet and try again.', { cause: error })
  })
  const json: unknown = await response.json().catch(() => undefined)
  const failure = errorSchema.safeParse(json)
  if (failure.success) throw new ApiRequestError(response.status, failure.data.fieldErrors?.file ?? failure.data.message, failure.data.code)
  const saved = answerSchema.safeParse(json)
  if (!saved.success) throw new Error('The photo could not be saved. Please try again.')
  return saved.data.data.path
}
