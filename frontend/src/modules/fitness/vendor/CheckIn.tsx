import { useEffect, useRef, useState } from 'react'
import { visitSchema, type VisitDto } from '@shared/contracts/fitness/partner'
import { ActionError, box, button, Field, Panel, useAction } from '../../../admin/look'
import { showTime } from './model'
import { useVenueApi, type VenueProps } from './parts'

/** The front desk: the 6 digits are typed, or read by a QR scanner on a cable, which types them and presses Enter. */
export function CheckInPage({ venue }: VenueProps) {
  const api = useVenueApi(venue)
  const { run, busy, error } = useAction()
  const [code, setCode] = useState('')
  const [visit, setVisit] = useState<VisitDto>()
  const input = useRef<HTMLInputElement>(null)

  // Ready for the next person, without touching the mouse.
  useEffect(() => {
    if (!busy) input.current?.focus()
  }, [busy])

  const send = async () => {
    setVisit(undefined)
    await run(async () => setVisit(await api('/check-ins', visitSchema, { method: 'POST', body: { code } })))
    setCode('')
  }
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <Panel title="Entry code" note='The customer opens the booking or membership in the Infinity app and taps "Show entry code". A code works once, for a minute.'>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (code.length === 6) void send()
          }}
        >
          <Field label="6-digit code" note="A QR scanner on USB works too: click the field and scan.">
            <input
              ref={input} inputMode="numeric" autoComplete="off" value={code} disabled={busy}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className={`${box} text-center text-3xl font-bold tracking-[0.4em]`}
            />
          </Field>
          <button type="submit" disabled={busy || code.length !== 6} className={`${button} w-full`}>
            {busy ? 'Checking…' : 'Check in'}
          </button>
        </form>
      </Panel>
      <ActionError error={error} />
      {visit && (
        <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 px-6 py-5 text-emerald-800">
          <p className="text-xl font-bold">Let in: {visit.customerName}</p>
          <p className="mt-1 text-sm">
            {visit.what} · {visit.people === 1 ? '1 person' : `${visit.people} people`} · {showTime(visit.at)}
          </p>
        </div>
      )}
      <p className="text-sm text-slate-500">No code? Open the class or the day pass and let the person in there.</p>
    </div>
  )
}
