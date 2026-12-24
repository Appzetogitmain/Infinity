import { useCallback, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { ownerMenuSchema, type ItemDto } from '@shared/contracts/food'
import { comboLimits, comboSchema, type ComboDto, type ComboLine } from '@shared/contracts/food/combos'
import { ActionError, box, Field, IconButton, ImageField, smallButton, useAction, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import type { Choice } from './menuData'
import { RestaurantField, Tick } from './menuParts'
import { api, inForm, rupees, toPaise } from './parts'

const newLine: ComboLine = { itemId: '', sizeName: '', quantity: 1 }
/** A moment in the time of this computer, as a date field wants it. */
const toLocal = (iso: string | null) => {
  if (!iso) return ''
  const at = new Date(iso)
  return new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}
const fromLocal = (value: string) => (value ? new Date(value).toISOString() : null)

/** Makes a combo, or changes one. */
export function ComboWindow({
  combo,
  restaurants,
  onClose,
  onSaved,
}: {
  combo?: ComboDto
  restaurants: Choice[]
  onClose: () => void
  onSaved: () => Promise<unknown>
}) {
  const { run, busy, error } = useAction()
  const [form, setForm] = useState({
    restaurantId: combo?.restaurantId ?? '',
    name: combo?.name ?? '',
    description: combo?.description ?? '',
    image: combo?.image ?? '',
    price: combo ? inForm(combo.pricePaise) : '',
    lines: combo ? combo.lines.map(({ itemId, sizeName, quantity }) => ({ itemId, sizeName, quantity })) : [newLine, newLine],
    isActive: combo?.isActive ?? true,
    startsAt: toLocal(combo?.startsAt ?? null),
    endsAt: toLocal(combo?.endsAt ?? null),
  })
  const set = (part: Partial<typeof form>) => setForm((now) => ({ ...now, ...part }))
  const submit = async () => {
    const { price, startsAt, endsAt, ...rest } = form
    const body = { ...rest, pricePaise: toPaise(price), startsAt: fromLocal(startsAt), endsAt: fromLocal(endsAt) }
    const saved = await run(async () => {
      await api(combo ? `/combos/${combo.id}` : '/combos', comboSchema, { method: combo ? 'PUT' : 'POST', body })
      await onSaved()
    })
    if (saved) onClose()
  }
  return (
    <Window
      wide
      title={combo ? 'Edit Combo' : 'Add Combo'}
      note={`${comboLimits.minDishes} to ${comboLimits.maxLines} dishes of one restaurant, at a price lower than buying them one by one.`}
      submit={combo ? 'Save' : 'Add Combo'}
      isBlocked={busy}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <RestaurantField
          value={form.restaurantId}
          options={combo ? [{ id: combo.restaurantId, name: combo.restaurantName }] : restaurants}
          disabled={Boolean(combo)}
          onChange={(restaurantId) => set({ restaurantId, lines: [newLine, newLine] })}
        />
        <Field label="Combo name">
          <input required minLength={2} maxLength={120} value={form.name} onChange={(e) => set({ name: e.target.value })} className={box} />
        </Field>
      </div>
      {form.restaurantId ? (
        <Lines key={form.restaurantId} restaurantId={form.restaurantId} lines={form.lines} onChange={(lines) => set({ lines })} />
      ) : (
        <p className="text-slate-500">Choose the restaurant first, then its dishes.</p>
      )}
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Combo price (₹)">
          <input required type="number" min={0.01} max={100_000} step={0.01} value={form.price} onChange={(e) => set({ price: e.target.value })} className={box} />
        </Field>
        <Field label="Starts (optional)">
          <input type="datetime-local" value={form.startsAt} onChange={(e) => set({ startsAt: e.target.value })} className={box} />
        </Field>
        <Field label="Ends (optional)">
          <input type="datetime-local" value={form.endsAt} onChange={(e) => set({ endsAt: e.target.value })} className={box} />
        </Field>
      </div>
      <Field label="Description (optional)">
        <textarea rows={2} maxLength={1000} value={form.description} onChange={(e) => set({ description: e.target.value })} className={box} />
      </Field>
      <ImageField label="Combo image (optional)" folder="food/combos" value={form.image} onChange={(image) => set({ image })} />
      <Tick on={form.isActive} label="Active" onChange={(isActive) => set({ isActive })} />
      <ActionError error={error} />
    </Window>
  )
}

const costOf = (items: ItemDto[], { itemId, sizeName, quantity }: ComboLine) => {
  const item = items.find((one) => one.id === itemId)
  const each = sizeName ? item?.variants.find((size) => size.name === sizeName)?.pricePaise : item?.pricePaise
  return (each ?? 0) * quantity
}

function Lines({ restaurantId, lines, onChange }: { restaurantId: string; lines: ComboLine[]; onChange: (lines: ComboLine[]) => void }) {
  const state = useLoad(useCallback(() => api(`/menus/${restaurantId}`, ownerMenuSchema), [restaurantId]))
  const setLine = (at: number, part: Partial<ComboLine>) => onChange(lines.map((line, index) => (index === at ? { ...line, ...part } : line)))
  return (
    <LoadState {...state}>
      {(menu) => {
        const items = menu.items.filter((item) => item.approvalStatus === 'approved')
        return (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            {lines.map((line, at) => {
              const sizes = items.find((item) => item.id === line.itemId)?.variants ?? []
              return (
                // A line has no id of its own, and lines never change places.
                <div key={at} className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[2fr_1fr_6rem_auto]">
                  <Field label="Dish">
                    <select required value={line.itemId} onChange={(e) => setLine(at, { itemId: e.target.value, sizeName: '' })} className={box}>
                      <option value="">Select dish</option>
                      {items.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Variant">
                    <select required={sizes.length > 0} disabled={!sizes.length} value={line.sizeName} onChange={(e) => setLine(at, { sizeName: e.target.value })} className={box}>
                      <option value="">{sizes.length ? 'Select size' : 'None'}</option>
                      {sizes.map((size) => (
                        <option key={size.id} value={size.name}>
                          {size.name} {rupees(size.pricePaise)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Qty">
                    <input
                      required
                      type="number"
                      min={1}
                      max={comboLimits.maxUnits}
                      value={line.quantity || ''}
                      onChange={(e) => setLine(at, { quantity: Number(e.target.value) })}
                      className={box}
                    />
                  </Field>
                  <IconButton
                    icon={Trash2}
                    tone="red"
                    label={`Remove dish ${at + 1}`}
                    disabled={lines.length <= comboLimits.minDishes}
                    onClick={() => onChange(lines.filter((_, index) => index !== at))}
                  />
                </div>
              )
            })}
            <div className="flex items-center justify-between">
              <button
                type="button"
                disabled={lines.length >= comboLimits.maxLines}
                onClick={() => onChange([...lines, newLine])}
                className={`${smallButton} inline-flex items-center gap-1`}
              >
                <Plus className="size-3.5" /> Add dish
              </button>
              <p className="text-slate-600">
                Bought one by one: <b className="text-slate-900">{rupees(lines.reduce((sum, line) => sum + costOf(items, line), 0))}</b>
              </p>
            </div>
          </div>
        )
      }}
    </LoadState>
  )
}
