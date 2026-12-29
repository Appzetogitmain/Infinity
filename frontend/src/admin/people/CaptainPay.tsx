import { useState, type FormEvent, type ReactNode } from 'react'
import {
  captainPayChangeSchema,
  captainPaySchema,
  deliveryPayOf,
  type CaptainPay,
  type DeliveryPay,
  type RideCommission,
} from '@shared/contracts/captain-pay'
import { inForm, rupees, toBps, toPaise } from '../kit'
import { ActionError, box, button, Field, Panel, useAction } from '../look'
import { LoadState } from '../../shell/Page'
import { useLoad } from '../../shell/useLoad'
import { adminSession } from '../../shell/session'

const fetchPay = () => adminSession.request('/captain-pay', captainPaySchema)
const savePay = (body: unknown) =>
  adminSession.request('/captain-pay', captainPaySchema, { method: 'PUT', body: captainPayChangeSchema.parse(body) })

type Values = Record<string, string>

/** One half of the captain pay: its fields, what they come to, and Save. */
function PayForm<T>({ isSet, start, read, save, children }: {
  isSet: boolean
  start: Values
  /** The rule as typed, or undefined while a field is empty or wrong. */
  read: (values: Values) => T | undefined
  save: (rule: T) => Promise<CaptainPay>
  children: (values: Values, set: (name: string, value: string) => void, rule: T | undefined) => ReactNode
}) {
  const [values, setValues] = useState(start)
  const [hasRule, setHasRule] = useState(isSet)
  const [isSaved, setIsSaved] = useState(false)
  const { run, busy, error } = useAction()
  const rule = read(values)
  const set = (name: string, value: string) => {
    setValues((before) => ({ ...before, [name]: value }))
    setIsSaved(false)
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!rule) return
    const saved = await run(() => save(rule))
    setIsSaved(saved)
    if (saved) setHasRule(true)
  }

  return (
    <form className="space-y-6" onSubmit={(event) => void submit(event)}>
      {!hasRule && (
        <p role="note" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Not set yet. Each service still pays what it was set to before. Save once to use one rule everywhere.
        </p>
      )}
      {children(values, set, rule)}
      <ActionError error={error} />
      <div className="flex items-center gap-3">
        <button type="submit" disabled={busy} className={button}>
          {busy ? 'Saving…' : 'Save'}
        </button>
        {isSaved && (
          <span role="status" className="text-sm font-medium text-emerald-700">
            Saved. New orders and rides use it.
          </span>
        )}
      </div>
    </form>
  )
}

function Amount({ label, name, note, values, set, max, step = 0.01 }: {
  label: string
  name: string
  note?: string
  values: Values
  set: (name: string, value: string) => void
  max?: number
  step?: number
}) {
  return (
    <Field label={label} note={note}>
      <input type="number" required min={0} max={max} step={step} value={values[name]} onChange={(e) => set(name, e.target.value)} className={box} />
    </Field>
  )
}

/** Every field filled with a number of 0 or more, or nothing is saved. */
const filled = (values: Values, names: string[]) => names.every((name) => values[name] !== '' && Number(values[name]) >= 0)

/* ---------- Delivery ---------- */

const readDelivery = (values: Values): DeliveryPay | undefined => {
  if (!filled(values, ['base', 'km', 'perKm'])) return undefined
  const parsed = captainPayChangeSchema.safeParse({
    delivery: {
      basePaise: toPaise(values.base!),
      includedKm: Number(values.km),
      perKmPaise: toPaise(values.perKm!),
      bonusBps: toBps(values.bonus || '0'),
      bonusFromPaise: toPaise(values.bonusFrom || '0'),
    },
  })
  return parsed.success ? parsed.data.delivery : undefined
}

export function DeliveryCommissionPage() {
  const state = useLoad(fetchPay)
  return (
    <LoadState {...state}>
      {({ delivery }) => (
        <PayForm
          isSet={delivery !== null}
          start={{
            base: delivery ? inForm(delivery.basePaise) : '',
            km: delivery ? String(delivery.includedKm) : '',
            perKm: delivery ? inForm(delivery.perKmPaise) : '',
            bonus: delivery?.bonusBps ? inForm(delivery.bonusBps) : '',
            bonusFrom: delivery?.bonusBps ? inForm(delivery.bonusFromPaise) : '',
          }}
          read={readDelivery}
          save={(rule) => savePay({ delivery: rule })}
        >
          {(values, set, rule) => (
            <>
              <Panel title="Pay for one delivery" note="The same for every service: Food, Grocery, Beauty and any added later. A tip goes to the captain on top.">
                <div className="grid gap-4 md:grid-cols-3">
                  <Amount label="Base pay (₹)" name="base" values={values} set={set} />
                  <Amount label="Kilometres in the base" name="km" values={values} set={set} max={100} step={0.1} />
                  <Amount label="Per km after that (₹)" name="perKm" values={values} set={set} />
                </div>
              </Panel>
              <Panel title="Extra on big orders" note="Leave both empty for no extra.">
                <div className="grid gap-4 md:grid-cols-2">
                  <Field label="From an order of (₹)">
                    <input type="number" min={0} step={0.01} value={values.bonusFrom} onChange={(e) => set('bonusFrom', e.target.value)} className={box} />
                  </Field>
                  <Field label="Extra, as a share of the order (%)">
                    <input type="number" min={0} max={100} step={0.01} value={values.bonus} onChange={(e) => set('bonus', e.target.value)} className={box} />
                  </Field>
                </div>
              </Panel>
              {rule && (
                <Panel title="Example">
                  <p className="text-sm text-slate-700">
                    A 5 km delivery of a ₹500 order pays the captain <b>{rupees(deliveryPayOf(rule, 5, 50_000))}</b>, plus any tip.
                  </p>
                </Panel>
              )}
            </>
          )}
        </PayForm>
      )}
    </LoadState>
  )
}

/* ---------- Rides ---------- */

const readRide = (values: Values): RideCommission | undefined => {
  if (!filled(values, ['amount'])) return undefined
  const parsed = captainPayChangeSchema.safeParse({
    ride:
      values.type === 'flat'
        ? { type: 'flat', paise: toPaise(values.amount!) }
        : { type: 'percent', bps: toBps(values.amount!) },
  })
  return parsed.success ? parsed.data.ride : undefined
}

/** What the platform keeps from a fare of ₹200, and what is left for the captain. */
const exampleOf = (rule: RideCommission) => {
  const kept = Math.min(20_000, rule.type === 'percent' ? Math.round((20_000 * rule.bps) / 10_000) : rule.paise)
  return { kept, captain: 20_000 - kept }
}

export function RideCommissionPage() {
  const state = useLoad(fetchPay)
  return (
    <LoadState {...state}>
      {({ ride }) => (
        <PayForm
          isSet={ride !== null}
          start={{
            type: ride?.type ?? 'percent',
            amount: ride ? inForm(ride.type === 'percent' ? ride.bps : ride.paise) : '',
          }}
          read={readRide}
          save={(rule) => savePay({ ride: rule })}
        >
          {(values, set, rule) => (
            <>
              <Panel title="Commission on each ride" note="The same for every ride and parcel: all vehicles, all cities and outstation. The captain gets the rest, and the whole tip.">
                <div className="grid gap-4 md:grid-cols-2">
                  <Field label="Kept as">
                    <select value={values.type} onChange={(e) => set('type', e.target.value)} className={box}>
                      <option value="percent">A share of the fare (%)</option>
                      <option value="flat">A fixed amount (₹)</option>
                    </select>
                  </Field>
                  <Amount
                    label={values.type === 'flat' ? 'Commission (₹)' : 'Commission (%)'}
                    name="amount"
                    values={values}
                    set={set}
                    max={values.type === 'flat' ? 100_000 : 100}
                  />
                </div>
              </Panel>
              {rule && (
                <Panel title="Example">
                  <p className="text-sm text-slate-700">
                    On a ₹200 fare the platform keeps <b>{rupees(exampleOf(rule).kept)}</b> and the captain gets <b>{rupees(exampleOf(rule).captain)}</b>, plus any tip.
                  </p>
                </Panel>
              )}
            </>
          )}
        </PayForm>
      )}
    </LoadState>
  )
}
