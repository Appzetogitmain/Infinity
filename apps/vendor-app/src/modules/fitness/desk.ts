import { NativeModules, Platform } from 'react-native'
import { FILE_PREFIX, uploadedFileSchema } from '@shared/contracts/files'
import { errorSchema } from '@shared/contracts/http'
import { z } from 'zod'
import { photoUrl } from '../../api'
import { readSaved } from '../../storage'

/** The QR scanner and the photo chooser. Android: DeskPackage.kt. A browser has only the chooser, an iPhone neither. */
const desk = NativeModules.Desk as { scan: () => Promise<string>; pickPhoto: () => Promise<string> } | undefined

export const canScan = desk !== undefined
export const canPickPhoto = canScan || Platform.OS === 'web'

/** The text of a QR code. Empty when the scanner was closed. */
export async function scan() {
  try {
    return (await desk?.scan()) ?? ''
  } catch (error) {
    throw new Error('The scanner could not open. Type the 6 digits instead.', { cause: error })
  }
}

/** The parts of a browser's file chooser that are used here. */
type Chooser = { type: string; accept: string; files: ArrayLike<{ name: string }> | null; onchange: () => void; oncancel: () => void; click: () => void }
type Browser = { document?: { createElement: (tag: 'input') => Chooser } }

const chooseInBrowser = () =>
  new Promise<object | undefined>((resolve) => {
    const input = (globalThis as unknown as Browser).document?.createElement('input')
    if (!input) return resolve(undefined)
    input.type = 'file'
    input.accept = 'image/png,image/jpeg,image/webp'
    input.onchange = () => resolve(input.files?.[0])
    input.oncancel = () => resolve(undefined)
    input.click()
  })

const answerSchema = z.object({ data: uploadedFileSchema })

/** Lets the person choose a photo and keeps it on our server. Gives the path to save, or undefined when none was chosen. */
export async function uploadPhoto() {
  const uri = desk ? await desk.pickPhoto() : ''
  const file = desk ? uri && { name: 'photo.jpg', type: 'image/jpeg', uri } : await chooseInBrowser()
  if (!file) return undefined
  const form = new FormData()
  // React Native reads the file from its address; a browser takes the file itself.
  form.append('file', file as unknown as Blob)
  // `api` sends only JSON, so this sends the file itself.
  const user = await readSaved<{ token?: string }>('user')
  const response = await fetch(photoUrl(FILE_PREFIX).slice(0, -FILE_PREFIX.length) + '/fitness/partner/photos', {
    body: form, headers: { Authorization: `Bearer ${user?.token ?? ''}` }, method: 'POST',
  }).catch((error: unknown) => {
    throw new Error('Could not connect. Check your internet and try again.', { cause: error })
  })
  const json: unknown = await response.json().catch(() => undefined)
  const saved = answerSchema.safeParse(json)
  if (saved.success) return saved.data.data.path
  const failure = errorSchema.safeParse(json)
  throw new Error((failure.data && (Object.values(failure.data.fieldErrors ?? {})[0] ?? failure.data.message)) || 'The photo could not be saved. Choose one up to 5 MB.')
}
