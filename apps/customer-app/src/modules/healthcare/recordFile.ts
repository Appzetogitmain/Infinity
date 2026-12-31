import { Linking } from 'react-native'
import { FILE_PREFIX } from '@shared/contracts/files'
import { recordLinkSchema, recordSchema } from '@shared/contracts/healthcare'
import type { RecordInput } from '@shared/contracts/healthcare'
import { ApiRequestError, errorSchema } from '@shared/contracts/http'
import { z } from 'zod'
import picker from '../../NativePicker'
import { api, photoUrl } from '../../api'
import type { User } from '../../auth'

/** Only the Android app can open the camera and the gallery so far. */
export const canPickPhoto = picker !== null
/** Gives the place of the photo on the phone, or '' when nothing was picked. */
export const choosePhoto = async (camera: boolean) => (await picker?.photo(camera)) ?? ''

/** api.ts keeps the server's address to itself. The address of a stored photo starts with it. */
const apiBase = () => photoUrl(FILE_PREFIX).slice(0, -FILE_PREFIX.length)

/** `api` sends everything as JSON, so a file goes out from here. Errors can be shown as they are. */
export async function sendRecord(uri: string, input: RecordInput, { token }: Pick<User, 'token'>) {
  const form = new FormData()
  Object.entries(input).forEach(([name, value]) => form.append(name, value))
  // React Native reads the file at `uri` itself. The types only know the files of a browser.
  form.append('file', { name: 'record.jpg', type: 'image/jpeg', uri } as unknown as Blob)
  const response = await fetch(`${apiBase()}/healthcare/records`, { body: form, headers: { Authorization: `Bearer ${token}` }, method: 'POST' }).catch((error: unknown) => {
    throw new Error('Could not connect. Check your internet and try again.', { cause: error })
  })
  const json: unknown = await response.json().catch(() => undefined)
  const failure = errorSchema.safeParse(json)
  if (failure.success) throw new ApiRequestError(response.status, failure.data.message, failure.data.code, failure.data.fieldErrors)
  if (!z.object({ data: recordSchema }).safeParse(json).success) throw new Error('The record could not be saved. Please try again.')
}

/** Opens an address that the server just made, without the login. */
export const openPath = (path: string) => Linking.openURL(apiBase() + path)

/** Shows the file in the viewer of the phone. The link works for two minutes. */
export async function openRecord(id: string) {
  const { path } = await api(`/healthcare/records/${id}/link`, recordLinkSchema, { method: 'POST' })
  await openPath(path)
}
