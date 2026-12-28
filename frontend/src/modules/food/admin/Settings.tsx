import { useState, type FormEvent, type ReactNode } from 'react'
import { foodSettingsSchema, type CancelPolicy, type FoodSettings } from '@shared/contracts/food'
import { ActionError, box, button, card, Field, Panel, plainButton, Switch, Toolbar, useAction } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, inForm, toPaise } from './parts'

const fetchSettings = () => api('/settings', foodSettingsSchema)
/** Two pages write one row. Each reads it again before saving, so it keeps what the other page changed. */
const saveSettings = async (change: (now: FoodSettings) => FoodSettings) =>
  api('/settings', foodSettingsSchema, { method: 'PUT', body: change(await fetchSettings()) })

/* ---------- Delivery & Platform Fees ---------- */

const Num = ({ label, name, value, note, step = 0.01, ...limits }: {
  label: string
  name: string
  value: string | number
  note?: string
  step?: number
  min?: number
  max?: number
  required?: boolean
  placeholder?: string
}) => (
  <Field label={label} note={note}>
    <input name={name} type="number" min={0} step={step} defaultValue={value} className={box} {...limits} />
  </Field>
)
const Check = ({ label, name, value }: { label: string; name: string; value: boolean }) => (
  <label className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm">
    <input name={name} type="checkbox" defaultChecked={value} className="size-4 accent-emerald-600" /> {label}
  </label>
)
const Grid = ({ children }: { children: ReactNode }) => <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
const optional = (paise: number | null) => (paise === null ? '' : inForm(paise))

/** What a form field holds. Rupees and percent become paise and hundredths of a percent. */
function fieldsOf(data: FormData) {
  const text = (name: string) => String(data.get(name) ?? '')
  const cents = (name: string) => toPaise(text(name) || '0')
  const centsOrNull = (name: string) => (text(name) ? cents(name) : null)
  const count = (name: string) => Number(text(name) || 0)
  return { text, cents, centsOrNull, count, has: (name: string) => data.has(name) }
}
type Fields = ReturnType<typeof fieldsOf>

/** A page that changes its own part of the Food settings and leaves the rest as it is. */
function SettingsForm({ note, save, read, children }: {
  note: string
  save: string
  read: (fields: Fields, now: FoodSettings) => FoodSettings
  children: (settings: FoodSettings) => ReactNode
}) {
  const state = useLoad(fetchSettings)
  const { run, busy, error } = useAction()
  const [isSaved, setIsSaved] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = fieldsOf(new FormData(event.currentTarget))
    setIsSaved(await run(async () => state.setData(await saveSettings((now) => read(fields, now)))))
  }

  return (
    <LoadState {...state}>
      {(s) => (
        <form className="space-y-6" onSubmit={(e) => void submit(e)} onChange={() => setIsSaved(false)}>
          <Toolbar note={`${note} A change applies to new orders only.`}>
            {isSaved && (
              <span role="status" className="text-sm font-medium text-emerald-700">
                Saved. New orders use it.
              </span>
            )}
            <button type="submit" disabled={busy} className={button}>
              {busy ? 'Saving…' : save}
            </button>
          </Toolbar>
          <ActionError error={error} />
          {children(s)}
        </form>
      )}
    </LoadState>
  )
}

/* ---------- Delivery Fee Management: User Side ---------- */

const readUserFee = ({ cents, centsOrNull, count, has }: Fields, now: FoodSettings): FoodSettings => ({
  ...now,
  delivery: {
    ...now.delivery,
    customer: { basePaise: cents('cBase'), includedKm: count('cKm'), perKmPaise: cents('cPerKm') },
    minFeePaise: centsOrNull('minFee'),
    maxFeePaise: centsOrNull('maxFee'),
  },
  freeDelivery: { isEnabled: has('freeOn'), maxDistanceKm: count('freeKm'), minOrderPaise: cents('freeMin') },
})

export const UserDeliveryFeePage = () => (
  <SettingsForm note="The delivery fee a customer pays for a Food order." save="Save Delivery Fee" read={readUserFee}>
    {(s) => (
      <>
        <Panel title="Delivery Fee by Distance" note="The base covers the first kilometres. After that the customer pays for each kilometre.">
          <Grid>
            <Num label="Customer base fee (₹)" name="cBase" value={inForm(s.delivery.customer.basePaise)} />
            <Num label="Kilometres in the base" name="cKm" value={s.delivery.customer.includedKm} max={100} />
            <Num label="Per km after that (₹)" name="cPerKm" value={inForm(s.delivery.customer.perKmPaise)} />
            <Num label="Smallest fee (₹)" name="minFee" value={optional(s.delivery.minFeePaise)} placeholder="None" />
            <Num label="Largest fee (₹)" name="maxFee" value={optional(s.delivery.maxFeePaise)} placeholder="None" />
          </Grid>
        </Panel>
        <Panel
          title="Free Delivery"
          note="The platform pays for it. The delivery boy is still paid in full."
          action={<Check label="Enable Free Delivery" name="freeOn" value={s.freeDelivery.isEnabled} />}
        >
          <Grid>
            <Num label="Within (km)" name="freeKm" value={s.freeDelivery.maxDistanceKm} required min={0.1} step={0.1} max={50} />
            <Num label="From order of (₹)" name="freeMin" value={inForm(s.freeDelivery.minOrderPaise)} />
          </Grid>
        </Panel>
      </>
    )}
  </SettingsForm>
)

/* ---------- Delivery Fee Management: Delivery Men ---------- */

const readCommission = ({ cents, count, has }: Fields, now: FoodSettings): FoodSettings => ({
  ...now,
  delivery: { ...now.delivery, rider: { basePaise: cents('rBase'), includedKm: count('rKm'), perKmPaise: cents('rPerKm') } },
  riderIncentive: { isEnabled: has('bonusOn'), minOrderPaise: cents('bonusMin'), bps: cents('bonus') },
})

export const DeliveryCommissionPage = () => (
  <SettingsForm note="The commission a delivery boy earns for a Food order." save="Save Commission" read={readCommission}>
    {(s) => (
      <>
        <Panel title="Commission for each order" note="Set apart from the delivery fee of the customer. A tip goes to the delivery boy on top.">
          <Grid>
            <Num label="Base commission (₹)" name="rBase" value={inForm(s.delivery.rider.basePaise)} />
            <Num label="Kilometres in the base" name="rKm" value={s.delivery.rider.includedKm} max={100} />
            <Num label="Per km after that (₹)" name="rPerKm" value={inForm(s.delivery.rider.perKmPaise)} />
          </Grid>
        </Panel>
        <Panel
          title="Extra on big orders"
          note="When the food reaches the threshold, the delivery boy gets an extra payout: a percentage of the food."
          action={<Check label="Enable Incentive" name="bonusOn" value={s.riderIncentive.isEnabled} />}
        >
          <Grid>
            <Num label="Order Amount Threshold (₹)" name="bonusMin" value={inForm(s.riderIncentive.minOrderPaise)} />
            <Num label="Incentive Percentage (%)" name="bonus" value={inForm(s.riderIncentive.bps)} max={100} />
          </Grid>
        </Panel>
      </>
    )}
  </SettingsForm>
)

/* ---------- Platform Fees & Limits ---------- */

const readFees = ({ text, cents, count, has }: Fields, now: FoodSettings): FoodSettings => ({
  ...now,
  gstBps: cents('gst'),
  platformFeePaise: cents('platformFee'),
  platformFeeGstBps: text('platformFeeGst') ? cents('platformFeeGst') : 1800,
  cashLimitPaise: cents('cashLimit'),
  packaging: {
    isEnabled: has('packOn'),
    mode: text('packMode') === 'restaurant' ? 'restaurant' : 'platform',
    chargePaise: cents('packCharge'),
    itemsPerCharge: count('packItems'),
  },
  maxQuantityPerItem: text('maxQuantity') ? count('maxQuantity') : 99,
  maxRadiusKm: count('radius'),
  unansweredMinutes: count('unanswered'),
})

export const FeeSettingsPage = () => (
  <SettingsForm note="Platform fee, GST, order limits and packaging. Delivery fees are under Delivery Fee Management." save="Save Settings" read={readFees}>
    {(s) => (
      <>
          <Panel title="Platform Fee, GST and Limits">
            <Grid>
              <Num label="Platform Fee (₹)" name="platformFee" value={inForm(s.platformFeePaise)} />
              <Num label="GST Rate on food (%)" name="gst" value={inForm(s.gstBps)} max={100} />
              <Num label="GST on Platform Fee (%)" name="platformFeeGst" value={inForm(s.platformFeeGstBps)} max={100} placeholder="18" note="Leave it empty for 18%." />
              <Num
                label="Cash Order Limit (₹)"
                name="cashLimit"
                value={inForm(s.cashLimitPaise)}
                note="0 is no limit. Cash is the only way to pay now, so an order above the limit cannot be placed."
              />
              <Num label="Max Quantity Per Item" name="maxQuantity" value={s.maxQuantityPerItem} step={1} min={1} max={999} placeholder="99" note="Leave it empty for 99." />
              <Num label="Furthest Delivery (km)" name="radius" value={s.maxRadiusKm} required min={1} step={0.1} max={100} note="No restaurant delivers further." />
              <Num label="Cancel Unanswered After (minutes)" name="unanswered" value={s.unansweredMinutes} required step={1} min={1} max={120} note="When the restaurant does not answer an order." />
            </Grid>
          </Panel>
          <Panel
            title="Packaging"
            note="Charge a flat amount, or let each restaurant charge for its own dishes."
            action={<Check label="Enable Packaging Charge" name="packOn" value={s.packaging.isEnabled} />}
          >
            <Grid>
              <Field label="Who gets it">
                <select name="packMode" defaultValue={s.packaging.mode} className={box}>
                  <option value="platform">Platform, flat charge</option>
                  <option value="restaurant">Restaurant, per item</option>
                </select>
              </Field>
              <Num label="Flat charge (₹)" name="packCharge" value={inForm(s.packaging.chargePaise)} />
              <Num label="Charge once per this many items" name="packItems" value={s.packaging.itemsPerCharge} step={1} max={999} note="0 is once per order." />
            </Grid>
          </Panel>
      </>
    )}
  </SettingsForm>
)

/* ---------- Cancellation Policies ---------- */

const presets = [2, 5, 10, 15]

export function CancellationPage() {
  const state = useLoad(fetchSettings)
  return (
    <LoadState {...state}>
      {({ cancelPolicy }) => <CancelForm key={JSON.stringify(cancelPolicy)} saved={cancelPolicy} onSaved={state.setData} />}
    </LoadState>
  )
}

const Row = ({ title, note, children }: { title: string; note: string; children: ReactNode }) => (
  <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
    <div>
      <p className="font-medium text-slate-900">{title}</p>
      <p className="mt-0.5 text-sm text-slate-500">{note}</p>
    </div>
    {children}
  </div>
)

function CancelForm({ saved, onSaved }: { saved: CancelPolicy; onSaved: (settings: FoodSettings) => void }) {
  const { run, busy, error } = useAction()
  const [form, setForm] = useState(saved)
  /** What is typed in the box. Empty: no limit. */
  const [minutes, setMinutes] = useState(String(saved.afterAcceptMinutes ?? ''))
  const setTime = (value: string) => {
    setMinutes(value)
    setForm((now) => ({ ...now, afterAcceptMinutes: value ? Number(value) : null }))
  }
  /** Switching it off hides the minutes, so a wrong number there must not block the saving. */
  const switchAfterAccept = (allowAfterAccept: boolean) => {
    if (!allowAfterAccept) setTime(String(saved.afterAcceptMinutes ?? ''))
    setForm((now) => ({ ...now, allowAfterAccept }))
  }
  const time = form.afterAcceptMinutes
  const isTime = time === null || (Number.isInteger(time) && time >= 1 && time <= 120)
  const isChanged =
    form.allowAfterAccept !== saved.allowAfterAccept || form.stopWhenPreparing !== saved.stopWhenPreparing || time !== saved.afterAcceptMinutes
  const until = form.stopWhenPreparing ? 'the kitchen starts preparing it' : 'the food is packed'
  const summary = !form.allowAfterAccept
    ? 'Customers can cancel only while the restaurant has not accepted the order.'
    : time === null
      ? `Customers can cancel after the restaurant accepts, until ${until}.`
      : `Customers can cancel for ${isTime ? time : '…'} minute${time === 1 ? '' : 's'} after the restaurant accepts, but not once ${until.replace('starts', 'has started')}.`
  const pill = (isOn: boolean) =>
    `rounded-full border px-3 py-1.5 text-sm font-medium ${isOn ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 text-slate-700 hover:bg-slate-50'}`

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <p className="text-sm text-slate-600">
        How long a customer can still cancel a food order after the restaurant accepts it. An order keeps the rules it was placed with.
      </p>
      <section className={`${card} overflow-hidden`}>
        <Row title="Allow cancelling after the restaurant accepts" note="Off: the customer can no longer cancel from the moment the restaurant accepts.">
          <Switch label="Allow cancelling after the restaurant accepts" on={form.allowAfterAccept} onChange={switchAfterAccept} />
        </Row>
        {form.allowAfterAccept && (
          <>
            <div className="border-b border-slate-100 px-5 py-4">
              <p className="font-medium text-slate-900">For how long</p>
              <p className="mt-0.5 text-sm text-slate-500">Counted from the moment the restaurant accepts.</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button type="button" aria-pressed={time === null} onClick={() => setTime('')} className={pill(time === null)}>
                  No limit
                </button>
                {presets.map((preset) => (
                  <button key={preset} type="button" aria-pressed={time === preset} onClick={() => setTime(String(preset))} className={pill(time === preset)}>
                    {preset} min
                  </button>
                ))}
                <input
                  aria-label="Minutes"
                  type="number"
                  min={1}
                  max={120}
                  value={minutes}
                  onChange={(e) => setTime(e.target.value)}
                  className="w-20 rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-900"
                />
                <span className="text-sm text-slate-600">minutes</span>
              </div>
              {!isTime && <p className="mt-1.5 text-xs text-rose-600">Choose between 1 and 120 minutes.</p>}
            </div>
            <Row
              title="Stop once the kitchen starts preparing"
              note="Recommended. When the restaurant marks the order Preparing, cancelling ends even if minutes are left."
            >
              <Switch label="Stop once the kitchen starts preparing" on={form.stopWhenPreparing} onChange={(stopWhenPreparing) => setForm({ ...form, stopWhenPreparing })} />
            </Row>
          </>
        )}
        <p className="bg-slate-50 px-5 py-3 text-sm text-slate-700">{summary}</p>
      </section>
      <ActionError error={error} />
      <div className="flex justify-end gap-2">
        {isChanged && (
          <button
            type="button"
            className={plainButton}
            onClick={() => {
              setForm(saved)
              setMinutes(String(saved.afterAcceptMinutes ?? ''))
            }}
          >
            Discard
          </button>
        )}
        <button
          type="button"
          disabled={busy || !isChanged || !isTime}
          className={button}
          onClick={() => void run(async () => onSaved(await saveSettings((now) => ({ ...now, cancelPolicy: form }))))}
        >
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>
  )
}
