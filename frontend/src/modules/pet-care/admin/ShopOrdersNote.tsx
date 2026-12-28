import { sessionSchema } from '@shared/contracts/admin'
import { ApiRequestError, errorSchema } from '@shared/contracts/http'
import { ActionError, smallButton, useAction } from '../../../admin/look'
import { adminSession } from '../../../shell/session'

/* The note of a vet is private, as the papers in parts.tsx: it is fetched with the sign-in and shown from memory. */
const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api/v1'
const shown = ['image/jpeg', 'image/png', 'application/pdf']

async function fetchNote(orderId: string) {
  const stored = sessionSchema.safeParse(JSON.parse(localStorage.getItem(`infinity.${adminSession.panel}.session`) ?? 'null'))
  const response = await fetch(`${API_BASE}/pet-care/admin/shop/orders/${orderId}/vet-note`, { headers: stored.success ? { Authorization: `Bearer ${stored.data.token}` } : {} })
  if (!response.ok) {
    const failure = errorSchema.safeParse(await response.json().catch(() => undefined))
    throw failure.success ? new ApiRequestError(response.status, failure.data.message, failure.data.code) : new Error('The note could not be opened.')
  }
  const file = await response.blob()
  // Only what the server says it keeps is shown, so a tab never runs a file as a page.
  if (!shown.includes(file.type)) throw new Error('The note could not be opened.')
  return file
}

export function ViewNote({ orderId }: { orderId: string }) {
  const { run, busy, error } = useAction()
  const open = () => {
    // The tab is opened at the click: a browser blocks a tab that opens later.
    const tab = window.open('', '_blank')
    void run(async () => {
      try {
        const url = URL.createObjectURL(await fetchNote(orderId))
        window.setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000)
        if (tab) tab.location.replace(url)
        else Object.assign(document.createElement('a'), { href: url, download: 'vet-note' }).click()
      } catch (reason) {
        tab?.close()
        throw reason
      }
    })
  }
  return (
    <div>
      <button type="button" disabled={busy} className={smallButton} onClick={open}>{busy ? 'Opening…' : 'View note'}</button>
      <ActionError error={error} />
    </div>
  )
}
