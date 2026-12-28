import { NativeModules, Platform } from 'react-native'
import { FILE_PREFIX } from '@shared/contracts/files'
import { ApiRequestError, errorSchema } from '@shared/contracts/http'
import { z } from 'zod'
import { photoUrl } from '../../api'
import { readSaved } from '../../storage'

const isWeb = Platform.OS === 'web'
// Android: PhotoPickerModule.kt. iOS has none yet.
const picker = NativeModules.PhotoPicker as { photo: (camera: boolean) => Promise<string> } | undefined

/** The browser takes any file, the phone only photos. */
export const canPickFile = isWeb || picker !== undefined
/** The phone has two ways to a photo. A browser has one. */
export const hasCamera = !isWeb && picker !== undefined

/** The browser's own File, or a photo of the phone. */
type PickedFile = { name: string; size: number } | { name: string; type: string; uri: string }
type FileInput = { type: string; accept: string; files: ArrayLike<{ name: string; size: number }> | null; onchange: (() => void) | null; click: () => void }
type Browser = { document?: { createElement: (tag: 'input') => FileInput } }

/** A chooser that is not on the page can be thrown away by the browser before it answers. This keeps it. */
let chooser: FileInput | undefined

/** Call it straight from a tap, or the browser refuses. Nothing happens when the person closes it without choosing. */
export function pickFile(accept: string, onPicked: (file: PickedFile) => void, { camera = false, onError }: { camera?: boolean; onError?: (message: string) => void } = {}) {
  if (picker && !isWeb) {
    picker.photo(camera).then(
      (uri) => uri && onPicked({ name: 'photo.jpg', type: 'image/jpeg', uri }),
      () => onError?.(camera ? 'The camera could not be opened.' : 'This photo could not be read. Choose another one.')
    )
    return
  }
  chooser = (globalThis as unknown as Browser).document?.createElement('input')
  if (!chooser) return
  const input = chooser
  input.type = 'file'
  input.accept = accept
  input.onchange = () => {
    const file = input.files?.[0]
    if (file) onPicked(file)
  }
  input.click()
}

/** api.ts keeps the server's address to itself. The address of a stored photo starts with it. */
export const apiBase = () => photoUrl(FILE_PREFIX).slice(0, -FILE_PREFIX.length)
export const savedToken = async () => (await readSaved<{ token?: string }>('user'))?.token ?? ''

/** Posts a file with the words beside it. `api` sends everything as JSON, so it goes out from here. Errors can be shown as they are. */
export async function sendFile<T extends z.ZodType>(path: string, schema: T, file: PickedFile, words: Record<string, string> = {}): Promise<z.infer<T>> {
  const form = new FormData()
  Object.entries(words).forEach(([name, value]) => form.append(name, value))
  // React Native reads the photo at its `uri` itself.
  form.append('file', file as unknown as Blob)
  const headers = { Authorization: `Bearer ${await savedToken()}` }
  const response = await fetch(`${apiBase()}${path}`, { body: form, headers, method: 'POST' }).catch((error: unknown) => {
    throw new Error('Could not connect. Check your internet and try again.', { cause: error })
  })
  const json: unknown = await response.json().catch(() => undefined)
  const failure = errorSchema.safeParse(json)
  if (failure.success) {
    const { message, code, fieldErrors } = failure.data
    throw new ApiRequestError(response.status, fieldErrors?.file ?? message, code, fieldErrors)
  }
  const saved = schema.safeParse(z.object({ data: z.unknown() }).safeParse(json).data?.data)
  if (!saved.success) throw new ApiRequestError(response.status, 'Unexpected response from the server.', 'BAD_RESPONSE')
  return saved.data
}
