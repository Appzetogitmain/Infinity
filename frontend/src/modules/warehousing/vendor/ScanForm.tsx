import type { ReactNode } from 'react'
import { button } from '../../../admin/look'

/** One step on the floor. A scanner on USB or Bluetooth types the code and presses Enter. */
export function ScanForm({ busy, submit, isReady, onSubmit, children }: { busy: boolean; submit: string; isReady: boolean; onSubmit: () => void; children: ReactNode }) {
  const send = () => { if (isReady && !busy) onSubmit() }
  /** The Enter of a scanner: on to the next empty field, or save when nothing is missing. */
  const enter = (group: HTMLElement) => (isReady ? send() : [...group.querySelectorAll('input')].find(({ value }) => !value)?.focus())
  return (
    // No form element: a window is a form already, and a form inside a form reloads the page.
    <div role="group" className="flex flex-wrap items-end gap-3" onKeyDown={(e) => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement) { e.preventDefault(); enter(e.currentTarget) } }}>
      {children}
      <button type="button" className={button} disabled={busy || !isReady} onClick={send}>{busy ? 'Saving…' : submit}</button>
    </div>
  )
}
