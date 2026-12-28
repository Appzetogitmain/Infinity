import type { Picked } from './pickFile'

/** Choosing a file in the browser preview, where there is a file chooser. */

export type { Picked }
export const canPickPdf = true

type BrowserFile = { name: string; size: number; type: string }
type FileInput = {
  type: string
  accept: string
  files: ArrayLike<BrowserFile> | null
  onchange: (() => void) | null
  click: () => void
}
type Browser = { document?: { createElement: (tag: 'input') => FileInput } }

/** A chooser that is not on the page can be thrown away by the browser before it answers. This keeps it. */
let chooser: FileInput | undefined

/** Call it straight from a tap, or the browser refuses. Nothing happens when it is closed without choosing. */
export function pickFile(accept: string, onPicked: (file: Picked) => void) {
  const input = (globalThis as unknown as Browser).document?.createElement('input')
  if (!input) return
  input.type = 'file'
  input.accept = accept
  input.onchange = () => {
    const file = input.files?.[0]
    chooser = undefined
    if (file) onPicked({ name: file.name, part: file, size: file.size, type: file.type })
  }
  chooser = input
  chooser.click()
}
