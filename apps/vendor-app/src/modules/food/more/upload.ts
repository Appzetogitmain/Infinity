import { Platform } from 'react-native'
import { FILE_PREFIX } from '@shared/contracts/files'
import { ApiRequestError, errorSchema } from '@shared/contracts/http'
import { z } from 'zod'
import { photoUrl } from '../../../api'
import { readSaved } from '../../../storage'

/**
 * Sending a file. The app has no file chooser on a phone yet, so this works only in a browser,
 * and `api` sends everything as JSON, so a form with a file goes out from here.
 */

/** A file the person chose in the browser. It is the browser's own File; only what the app reads is named here. */
export type PickedFile = { name: string; size: number; type: string }

type FileInput = {
  type: string
  accept: string
  files: ArrayLike<PickedFile> | null
  onchange: (() => void) | null
  click: () => void
}
type Browser = { document?: { createElement: (tag: 'input') => FileInput } }

export const canPickFile = Platform.OS === 'web'

/** A chooser that is not on the page can be thrown away by the browser before it answers. This keeps it. */
let chooser: FileInput | undefined

/**
 * Opens the browser's file chooser. Call it straight from a tap, or the browser refuses.
 * Nothing happens when the person closes it without choosing.
 */
export function pickFile(accept: string, onPicked: (file: PickedFile) => void) {
  const input = (globalThis as unknown as Browser).document?.createElement('input')
  if (!input) return
  input.type = 'file'
  input.accept = accept
  input.onchange = () => {
    const file = input.files?.[0]
    chooser = undefined
    if (file) onPicked(file)
  }
  chooser = input
  chooser.click()
}

const successSchema = z.object({ data: z.unknown(), success: z.literal(true) })

/** api.ts keeps the server's address to itself. The address of a stored photo starts with it. */
const apiBase = () => photoUrl(FILE_PREFIX).slice(0, -FILE_PREFIX.length)

/**
 * Posts a form with a file as the logged-in partner. The token is the one saved at login, the same one `api` sends.
 * Errors can be shown as they are, as with `api`.
 */
export async function postForm<T extends z.ZodType>(path: string, schema: T, form: FormData): Promise<z.infer<T>> {
  const user = await readSaved<{ token?: string }>('user')
  let response: Response
  try {
    // No Content-Type here: the browser writes it, with the line that separates the parts.
    response = await fetch(`${apiBase()}${path}`, {
      body: form,
      headers: user?.token ? { Authorization: `Bearer ${user.token}` } : {},
      method: 'POST',
    })
  } catch (error) {
    throw new Error('Could not connect. Check your internet and try again.', { cause: error })
  }
  const json: unknown = await response.json().catch(() => undefined)
  const failure = errorSchema.safeParse(json)
  if (failure.success) {
    const { message, code, fieldErrors } = failure.data
    throw new ApiRequestError(response.status, message, code, fieldErrors)
  }
  const success = successSchema.safeParse(json)
  const result = success.success ? schema.safeParse(success.data.data) : undefined
  if (!result?.success) throw new ApiRequestError(response.status, 'Unexpected response from the server.', 'BAD_RESPONSE')
  return result.data
}
