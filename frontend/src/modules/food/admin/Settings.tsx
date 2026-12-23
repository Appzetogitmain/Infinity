import { useState, type FormEvent, type ReactNode } from 'react'
import { foodSettingsSchema, type FoodSettings } from '@shared/contracts/food'
import { Section } from '../../../admin/ui'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, button, control, Field, inForm, toPaise, useAction } from './parts'

const fetchSettings = () => api('/settings', foodSettingsSchema)

type Read = {
  /** Rupees or percent in the form, paise or bps in the API. */
  cents: (name: string) => number
  centsOrNull: (name: string) => number | null
  count: (name: string) => number
  countOrNull: (name: string) => number | null
  isOn: (name: string) => boolean
  text: (name: string) => string
}

/** One form over a part of the settings. The rest is sent back unchanged. */
function SettingsForm({ children, read }: { children: (value: FoodSettings) => ReactNode; read: (form: Read, now: FoodSettings) => FoodSettings }) {
  const state = useLoad(fetchSettings)
  const { run, busy, error } = useAction()
  const [isSaved, setIsSaved] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>, now: FoodSettings) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const text = (name: string) => String(data.get(name) ?? '')
    const body = read(
      {
        text,
        cents: (name) => toPaise(text(name) || '0'),
        centsOrNull: (name) => (text(name) ? toPaise(text(name)) : null),
        count: (name) => Number(text(name) || 0),
        countOrNull: (name) => (text(name) ? Number(text(name)) : null),
        isOn: (name) => data.has(name),
      },
      now
    )
    setIsSaved(await run(async () => state.setData(await api('/settings', foodSettingsSchema, { method: 'PUT', body }))))
  }

  return (
    <LoadState {...state}>
      {(value) => (
        <form className="space-y-8" onSubmit={(e) => void submit(e, value)} onChange={() => setIsSaved(false)}>
          {children(value)}
          <ActionError error={error} />
          <div className="flex items-center gap-3">
            <button type="submit" disabled={busy} className={button}>
              Save
            </button>
            {isSaved && <span role="status" className="text-sm text-emerald-700">Saved. New orders use it.</span>}
          </div>
        </form>
      )}
    </LoadState>
  )
}

const Num = ({ label, name, value, note, step = 0.01, ...limits }: {
  label: string
  name: string
  value: string | number
  note?: string
  step?: number
  min?: number
  max?: number
  placeholder?: string
}) => (
  <Field label={label} note={note}>
    <input name={name} type="number" min={0} step={step} defaultValue={value} className={control} {...limits} />
  </Field>
)
const Check = ({ label, name, value }: { label: string; name: string; value: boolean }) => (
  <label className="flex h-10 items-center gap-2 self-end text-sm font-medium">
    <input name={name} type="checkbox" defaultChecked={value} /> {label}
  </label>
)
const Grid = ({ children }: { children: ReactNode }) => <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
const optional = (paise: number | null) => (paise === null ? '' : inForm(paise))

export function FeeSettingsPage() {
  return (
    <SettingsForm
      read={(f, now) => ({
        ...now,
        gstBps: f.cents('gst'),
        platformFeePaise: f.cents('platformFee'),
        platformFeeGstBps: f.cents('platformFeeGst'),
        cashLimitPaise: f.cents('cashLimit'),
        delivery: {
          customer: { basePaise: f.cents('cBase'), includedKm: f.count('cKm'), perKmPaise: f.cents('cPerKm') },
          rider: { basePaise: f.cents('rBase'), includedKm: f.count('rKm'), perKmPaise: f.cents('rPerKm') },
          minFeePaise: f.centsOrNull('minFee'),
          maxFeePaise: f.centsOrNull('maxFee'),
        },
        freeDelivery: { isEnabled: f.isOn('freeOn'), maxDistanceKm: f.count('freeKm'), minOrderPaise: f.cents('freeMin') },
        riderIncentive: { isEnabled: f.isOn('bonusOn'), minOrderPaise: f.cents('bonusMin'), bps: f.cents('bonus') },
        packaging: {
          isEnabled: f.isOn('packOn'),
          mode: f.text('packMode') === 'restaurant' ? 'restaurant' : 'platform',
          chargePaise: f.cents('packCharge'),
          itemsPerCharge: f.count('packItems'),
        },
        maxQuantityPerItem: f.count('maxQuantity'),
        maxRadiusKm: f.count('radius'),
        unansweredMinutes: f.count('unanswered'),
      })}
    >
      {(s) => (
        <>
          <Section title="Tax and platform fee" note="All of these are 0 until you set them, except GST on the platform fee">
            <Grid>
              <Num label="GST on food (%)" name="gst" value={inForm(s.gstBps)} max={100} />
              <Num label="Platform fee (₹)" name="platformFee" value={inForm(s.platformFeePaise)} />
              <Num label="GST on platform fee (%)" name="platformFeeGst" value={inForm(s.platformFeeGstBps)} max={100} />
              <Num label="Cash order limit (₹)" name="cashLimit" value={inForm(s.cashLimitPaise)} note="0 is no limit" />
            </Grid>
          </Section>
          <Section title="Delivery fee the customer pays" note="The base covers the first kilometres. After that it is charged per kilometre.">
            <Grid>
              <Num label="Base (₹)" name="cBase" value={inForm(s.delivery.customer.basePaise)} />
              <Num label="Kilometres in the base" name="cKm" value={s.delivery.customer.includedKm} max={100} />
              <Num label="Per km after that (₹)" name="cPerKm" value={inForm(s.delivery.customer.perKmPaise)} />
              <span />
              <Num label="Smallest fee (₹)" name="minFee" value={optional(s.delivery.minFeePaise)} placeholder="None" />
              <Num label="Largest fee (₹)" name="maxFee" value={optional(s.delivery.maxFeePaise)} placeholder="None" />
            </Grid>
          </Section>
          <Section title="Pay of the delivery partner" note="Set separately from the fee. The platform keeps or pays the difference.">
            <Grid>
              <Num label="Base (₹)" name="rBase" value={inForm(s.delivery.rider.basePaise)} />
              <Num label="Kilometres in the base" name="rKm" value={s.delivery.rider.includedKm} max={100} />
              <Num label="Per km after that (₹)" name="rPerKm" value={inForm(s.delivery.rider.perKmPaise)} />
              <span />
              <Check label="Bonus on large orders" name="bonusOn" value={s.riderIncentive.isEnabled} />
              <Num label="Bonus from order of (₹)" name="bonusMin" value={inForm(s.riderIncentive.minOrderPaise)} />
              <Num label="Bonus (% of food)" name="bonus" value={inForm(s.riderIncentive.bps)} max={100} />
            </Grid>
          </Section>
          <Section title="Free delivery" note="The platform pays for it. The delivery partner is still paid in full.">
            <Grid>
              <Check label="Free delivery is on" name="freeOn" value={s.freeDelivery.isEnabled} />
              <Num label="Within (km)" name="freeKm" value={s.freeDelivery.maxDistanceKm} min={0.1} step={0.1} max={50} />
              <Num label="From order of (₹)" name="freeMin" value={inForm(s.freeDelivery.minOrderPaise)} />
            </Grid>
          </Section>
          <Section title="Packaging" note="Charge a flat amount, or let each restaurant charge for its own items">
            <Grid>
              <Check label="Packaging charge is on" name="packOn" value={s.packaging.isEnabled} />
              <Field label="Who gets it">
                <select name="packMode" defaultValue={s.packaging.mode} className={control}>
                  <option value="platform">Platform, flat charge</option>
                  <option value="restaurant">Restaurant, per item</option>
                </select>
              </Field>
              <Num label="Flat charge (₹)" name="packCharge" value={inForm(s.packaging.chargePaise)} />
              <Num label="Charge once per this many items" name="packItems" value={s.packaging.itemsPerCharge} step={1} max={999} note="0 is once per order" />
            </Grid>
          </Section>
          <Section title="Order limits" note="They apply to every restaurant">
            <Grid>
              <Num label="Most of one item" name="maxQuantity" value={s.maxQuantityPerItem} step={1} min={1} max={999} />
              <Num label="Furthest delivery (km)" name="radius" value={s.maxRadiusKm} min={1} step={0.1} max={100} />
              <Num label="Cancel unanswered after (minutes)" name="unanswered" value={s.unansweredMinutes} step={1} min={1} max={120} />
            </Grid>
          </Section>
        </>
      )}
    </SettingsForm>
  )
}

export function CancellationPage() {
  return (
    <SettingsForm
      read={(f, now) => ({
        ...now,
        cancelPolicy: {
          allowAfterAccept: f.isOn('afterAccept'),
          afterAcceptMinutes: f.countOrNull('minutes'),
          stopWhenPreparing: f.isOn('stopPreparing'),
        },
      })}
    >
      {({ cancelPolicy: policy }) => (
        <Section
          title="When customers can cancel"
          note="They can always cancel before the restaurant accepts, and never after the food is packed. Orders keep the rules they were placed with."
        >
          <Grid>
            <Check label="Also after the restaurant accepts" name="afterAccept" value={policy.allowAfterAccept} />
            <Num label="For how many minutes" name="minutes" value={policy.afterAcceptMinutes ?? ''} step={1} min={1} max={120} placeholder="No limit" />
            <Check label="Not once cooking has started" name="stopPreparing" value={policy.stopWhenPreparing} />
          </Grid>
        </Section>
      )}
    </SettingsForm>
  )
}
