import { Platform } from 'react-native'
export { postForm } from '../../../upload'

/**
 * Sending a file. The app has no file chooser on a phone yet, so this works only in a browser,
 * and `api` sends everything as JSON, so a form with a file goes out from `src/upload.ts`.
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
