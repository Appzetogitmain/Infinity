import { useState, type FormEvent, type ReactNode } from 'react'
import { captainPayChangeSchema, captainPaySchema, type DeliveryPay } from '@shared/contracts/captain-pay'
import { inForm, toBps, toPaise } from '../kit'
import { ActionError, box, button, Field, Panel, Toolbar, useAction } from '../look'
import { LoadState } from '../../shell/Page'
import { useLoad } from '../../shell/useLoad'
import { adminSession } from '../../shell/session'

const fetchPay = () => adminSession.request('/captain-pay', captainPaySchema)

const Num = ({ label, name, value, step = 0.01, ...limits }: {
  label: string
  name: string
  value: string | number
  step?: number
  max?: number
  required?: boolean
}) => (
  <Field label={label}>
    <input name={name} type="number" min={0} step={step} defaultValue={value} className={box} {...limits} />
  </Field>
)
const Grid = ({ children }: { children: ReactNode }) => <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>

const readPay = (data: FormData) => {
  const text = (name: string) => String(data.get(name) || '0')
  return captainPayChangeSchema.parse({
    delivery: {
      basePaise: toPaise(text('rBase')),
      includedKm: Number(text('rKm')),
      perKmPaise: toPaise(text('rPerKm')),
      incentive: { isEnabled: data.has('bonusOn'), minOrderPaise: toPaise(text('bonusMin')), bps: toBps(text('bonus')) },
    },
  })
}

/** What a captain earns for a delivery: the same fields as a module's own page had, now once for every service. */
export function DeliveryCommissionPage() {
  const state = useLoad(fetchPay)
  return <LoadState {...state}>{({ delivery }) => <Form saved={delivery} />}</LoadState>
}

function Form({ saved }: { saved: DeliveryPay | null }) {
  const { run, busy, error } = useAction()
  const [isSet, setIsSet] = useState(saved !== null)
  const [isSaved, setIsSaved] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const done = await run(() => adminSession.request('/captain-pay', captainPaySchema, { method: 'PUT', body: readPay(form) }))
    setIsSaved(done)
    if (done) setIsSet(true)
  }

  return (
    <form className="space-y-6" onSubmit={(e) => void submit(e)} onChange={() => setIsSaved(false)}>
      <Toolbar note="The commission a captain earns for a delivery, the same for every service. A change applies to new orders only.">
        {isSaved && (
          <span role="status" className="text-sm font-medium text-emerald-700">
            Saved. New orders use it.
          </span>
        )}
        <button type="submit" disabled={busy} className={button}>
          {busy ? 'Saving…' : 'Save Commission'}
        </button>
      </Toolbar>
      {!isSet && (
        <p role="note" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Not set yet. Each service still pays what it was set to before. Save once to use this everywhere.
        </p>
      )}
      <ActionError error={error} />
      <Panel title="Commission for each order" note="Set apart from the delivery fee of the customer. A tip goes to the captain on top.">
        <Grid>
          <Num label="Base commission (₹)" name="rBase" value={saved ? inForm(saved.basePaise) : ''} required />
          <Num label="Kilometres in the base" name="rKm" value={saved?.includedKm ?? ''} max={100} />
          <Num label="Per km after that (₹)" name="rPerKm" value={saved ? inForm(saved.perKmPaise) : ''} />
        </Grid>
      </Panel>
      <Panel
        title="Extra on big orders"
        note="When the order reaches the threshold, the captain gets an extra payout: a percentage of the order."
        action={
          <label className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm">
            <input name="bonusOn" type="checkbox" defaultChecked={saved?.incentive.isEnabled} className="size-4 accent-emerald-600" /> Enable Incentive
          </label>
        }
      >
        <Grid>
          <Num label="Order Amount Threshold (₹)" name="bonusMin" value={saved ? inForm(saved.incentive.minOrderPaise) : ''} />
          <Num label="Incentive Percentage (%)" name="bonus" value={saved ? inForm(saved.incentive.bps) : ''} max={100} />
        </Grid>
      </Panel>
    </form>
  )
}
