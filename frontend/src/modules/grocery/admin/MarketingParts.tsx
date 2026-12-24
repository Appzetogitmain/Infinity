import { useCallback } from 'react'
import { z } from 'zod'
import { box, Field, Pill, type Tone } from '../../../admin/look'
import { useLoad } from '../../../shell/useLoad'
import { api, inForm, rupees, toBps, toPaise, useAction } from './parts'

/** What the coupon, banner, campaign and cashback pages have in common. */

/* ---------- Loading and saving ---------- */

/** The rows behind one page, with the changes it can make. `path` may end with a filter such as "?kind=basic". */
export function useRows<T extends z.ZodType>(path: string, schema: T) {
  const fetchRows = useCallback(() => api(path, z.array(schema)), [path, schema])
  const state = useLoad(fetchRows)
  const { run, busy, error } = useAction()
  const address = path.split('?')[0]
  const save = (body: object, id?: string) =>
    run(async () => {
      await api(id ? `${address}/${id}` : address!, schema, { method: id ? 'PUT' : 'POST', body })
      await state.reload()
    })
  /** False when the person said no, or when it failed. */
  const remove = async (id: string, question: string) => {
    if (!window.confirm(question)) return false
    return run(async () => {
      await api(`${address}/${id}`, z.null(), { method: 'DELETE' })
      await state.reload()
    })
  }
  return { state, busy, error, save, remove }
}

/* ---------- Days ---------- */

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
export const showDay = (day: string | null) =>
  day ? new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : ''
export const showDays = ({ startDay, endDay }: Days) =>
  startDay || endDay ? `${showDay(startDay) || 'Any day'} - ${showDay(endDay) || 'No expiry'}` : 'Always'

type Days = { startDay: string | null; endDay: string | null }
export type Phase = 'live' | 'scheduled' | 'expired' | 'off'
/** Where a row stands today in India. */
export function phaseOf({ isActive, startDay, endDay }: Days & { isActive: boolean }): Phase {
  const now = today()
  if (endDay && endDay < now) return 'expired'
  if (!isActive) return 'off'
  return startDay && startDay > now ? 'scheduled' : 'live'
}
const phases: Record<Phase, [label: string, tone: Tone]> = {
  live: ['Active', 'green'],
  scheduled: ['Scheduled', 'blue'],
  expired: ['Expired', 'red'],
  off: ['Off', 'grey'],
}
export const PhasePill = ({ phase }: { phase: Phase }) => <Pill tone={phases[phase][1]}>{phases[phase][0]}</Pill>

/** The first and the last day in a form. "" is no limit. */
export type DaysForm = { startDay: string; endDay: string }
export const toDaysForm = (days?: Days): DaysForm => ({ startDay: days?.startDay ?? '', endDay: days?.endDay ?? '' })
export const fromDaysForm = ({ startDay, endDay }: DaysForm): Days => ({ startDay: startDay || null, endDay: endDay || null })

export function DayFields({ value, onChange, required = false }: { value: DaysForm; onChange: (value: DaysForm) => void; required?: boolean }) {
  const label = (name: string) => (required ? name : `${name} (optional)`)
  return (
    <>
      <Field label={label('Start date')}>
        <input type="date" required={required} max="9999-12-31" value={value.startDay} onChange={(e) => onChange({ ...value, startDay: e.target.value })} className={box} />
      </Field>
      <Field label={label('End date')} note="This day still counts.">
        <input
          type="date"
          required={required}
          min={value.startDay || undefined}
          max="9999-12-31"
          value={value.endDay}
          onChange={(e) => onChange({ ...value, endDay: e.target.value })}
          className={box}
        />
      </Field>
    </>
  )
}

/* ---------- Discounts ---------- */

type Discount = { discountType: 'percent' | 'flat'; percentBps: number; flatPaise: number; maxDiscountPaise: number }
export type DiscountForm = { type: 'percent' | 'flat'; value: string; most: string }

export const toDiscountForm = (row?: Discount): DiscountForm => ({
  type: row?.discountType ?? 'percent',
  value: row ? inForm(row.discountType === 'percent' ? row.percentBps : row.flatPaise) : '',
  most: row?.maxDiscountPaise ? inForm(row.maxDiscountPaise) : '',
})
export const fromDiscountForm = ({ type, value, most }: DiscountForm): Discount => ({
  discountType: type,
  percentBps: type === 'percent' ? toBps(value) : 0,
  flatPaise: type === 'flat' ? toPaise(value) : 0,
  maxDiscountPaise: type === 'percent' ? toPaise(most || '0') : 0,
})
export const showDiscount = (row: Discount) =>
  row.discountType === 'flat'
    ? rupees(row.flatPaise)
    : `${row.percentBps / 100}%${row.maxDiscountPaise ? ` (up to ${rupees(row.maxDiscountPaise)})` : ''}`

/** `word` is what is given: "Discount" or "Cashback". */
export function DiscountFields({ word, value, onChange }: { word: string; value: DiscountForm; onChange: (value: DiscountForm) => void }) {
  const isPercent = value.type === 'percent'
  return (
    <>
      <Field label={`${word} type`}>
        <select value={value.type} onChange={(e) => onChange({ ...value, type: e.target.value as DiscountForm['type'] })} className={box}>
          <option value="percent">Percentage</option>
          <option value="flat">Flat amount</option>
        </select>
      </Field>
      <Field label={isPercent ? `${word} (%)` : `${word} (₹)`}>
        <input
          type="number"
          required
          min={0.01}
          max={isPercent ? 100 : undefined}
          step={0.01}
          value={value.value}
          onChange={(e) => onChange({ ...value, value: e.target.value })}
          className={box}
        />
      </Field>
      <Field label={`Max ${word.toLowerCase()} (₹)`}>
        <input
          type="number"
          min={0}
          step={0.01}
          disabled={!isPercent}
          value={isPercent ? value.most : ''}
          onChange={(e) => onChange({ ...value, most: e.target.value })}
          placeholder={isPercent ? 'No limit' : 'Only for a percentage'}
          className={box}
        />
      </Field>
    </>
  )
}

/** A whole number that may be left empty. */
export const LimitField = ({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) => (
  <Field label={label}>
    <input type="number" min={1} step={1} value={value} onChange={(e) => onChange(e.target.value)} placeholder="No limit" className={box} />
  </Field>
)
export const RupeeField = ({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) => (
  <Field label={label}>
    <input type="number" min={0} step={0.01} value={value} onChange={(e) => onChange(e.target.value)} placeholder="0" className={box} />
  </Field>
)
