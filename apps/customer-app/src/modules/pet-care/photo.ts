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

/** Posts a photo of the phone with some words beside it. `api` sends everything as JSON, so a file goes out from here. Errors can be shown as they are. */
export async function sendPhoto<T extends z.ZodType>(path: string, schema: T, uri: string, { token }: Pick<User, 'token'>, words: Record<string, string> = {}): Promise<z.infer<T>> {
  const form = new FormData()
  Object.entries(words).forEach(([name, value]) => form.append(name, value))
  // React Native reads the file at `uri` itself. The types only know the files of a browser.
  form.append('file', { name: 'pet.jpg', type: 'image/jpeg', uri } as unknown as Blob)
  const response = await fetch(`${apiBase()}${path}`, { body: form, headers: { Authorization: `Bearer ${token}` }, method: 'POST' }).catch((error: unknown) => {
    throw new Error('Could not connect. Check your internet and try again.', { cause: error })
  })
  const json: unknown = await response.json().catch(() => undefined)
  const failure = errorSchema.safeParse(json)
  if (failure.success) throw new ApiRequestError(response.status, failure.data.fieldErrors?.file ?? failure.data.message, failure.data.code, failure.data.fieldErrors)
  const saved = schema.safeParse(z.object({ data: z.unknown() }).safeParse(json).data?.data)
  if (!saved.success) throw new Error('The photo could not be saved. Please try again.')
  return saved.data
}

/** Takes or chooses a photo. Gives its place on the phone, or '' when nothing was picked. */
export const choosePhoto = async (camera: boolean) => (await picker?.photo(camera)) ?? ''

/** Takes or chooses a photo and keeps it on the server. Gives the path to save with the pet or booking, or '' when nothing was picked. */
export async function pickPhoto(camera: boolean, user: Pick<User, 'token'>) {
  const uri = await choosePhoto(camera)
  return uri ? (await sendPhoto('/pet-care/pets/photo', uploadedFileSchema, uri, user)).path : ''
}
