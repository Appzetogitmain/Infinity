import { useState, type ReactNode } from 'react'
import type { ItemDto } from '@shared/contracts/food'
import { menuListLimit } from '@shared/contracts/food/menu-admin'
import { ActionError, box, control, Field, Pill, Window, type Tone } from '../../../admin/look'
import { useAction, words } from './parts'
import type { Choice } from './menuData'

/** Small pieces that several menu pages use. */

const markColours = { veg: 'border-emerald-600', egg: 'border-amber-500', non_veg: 'border-rose-600' }
/** The square that says vegetarian, egg or not vegetarian. */
export const FoodMark = ({ type }: { type: ItemDto['foodType'] }) => (
  <span role="img" aria-label={words(type)} title={words(type)} className={`inline-block size-3 shrink-0 rounded-sm border-2 ${markColours[type]}`} />
)

const approvalTones: Record<ItemDto['approvalStatus'], Tone> = { approved: 'green', pending: 'amber', rejected: 'red' }
export const Approval = ({ value }: { value: ItemDto['approvalStatus'] }) => <Pill tone={approvalTones[value]}>{words(value)}</Pill>

export const RestaurantFilter = ({ value, options, onChange }: { value: string; options: Choice[]; onChange: (id: string) => void }) => (
  <select aria-label="Restaurant" value={value} onChange={(e) => onChange(e.target.value)} className={`${control} max-w-60`}>
    <option value="">All restaurants</option>
    {options.map((shop) => (
      <option key={shop.id} value={shop.id}>
        {shop.name}
      </option>
    ))}
  </select>
)

export const RestaurantField = ({
  value,
  options,
  disabled,
  onChange,
}: {
  value: string
  options: Choice[]
  disabled?: boolean
  onChange: (id: string) => void
}) => (
  <Field label="Restaurant">
    <select required disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} className={box}>
      <option value="">Select restaurant</option>
      {options.map((shop) => (
        <option key={shop.id} value={shop.id}>
          {shop.name}
        </option>
      ))}
    </select>
  </Field>
)

/** The lists stop at a number of rows. Then the page says so instead of hiding the rest. */
export const ListLimit = ({ count }: { count: number }) =>
  count >= menuListLimit ? (
    <p className="text-xs text-amber-700">Only the {menuListLimit.toLocaleString('en-IN')} that changed last are listed.</p>
  ) : null

/** One line of a details window. */
export const Detail = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">{label}</p>
    <div className="mt-0.5 text-sm text-slate-900">{children}</div>
  </div>
)

export const Tick = ({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) => (
  <label className="flex items-center gap-3 text-sm font-medium text-slate-700">
    <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="size-4" /> {label}
  </label>
)

/** Asks for the reason of a rejection. The restaurant reads it. */
export function RejectWindow({ name, onClose, onReject }: { name: string; onClose: () => void; onReject: (reason: string) => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState('')
  const submit = async () => {
    if (await run(() => onReject(reason.trim()))) onClose()
  }
  return (
    <Window
      title={`Reject "${name}"`}
      note="The restaurant sees this reason."
      submit="Reject"
      isBlocked={busy || reason.trim().length < 3}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      <Field label="Reason">
        <textarea autoFocus required rows={4} minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
    </Window>
  )
}
