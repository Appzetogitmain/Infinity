import { useCallback, useState, type ReactNode } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { dietaryTags, foodTypes, mealTimes, ownerMenuSchema, weekdays, type BrandDto, type ItemDto } from '@shared/contracts/food'
import { adminItemSchema, type AdminItemDto } from '@shared/contracts/food/menu-admin'
import { ActionError, box, Field, IconButton, ImageField, smallButton, useAction, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { dishToBody, dishToForm, newDish, newSize, toggle, type DishForm, type SizeForm } from './dishForm'
import type { Choice } from './menuData'
import { RestaurantField, Tick } from './menuParts'
import { api, rupees, words } from './parts'

type Set = (part: Partial<DishForm>) => void
const group = 'space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4'
const money = { type: 'number', min: 0, max: 100_000, step: 0.01, inputMode: 'decimal', className: box } as const
const whole = { type: 'number', min: 1, max: 999, step: 1, inputMode: 'numeric', className: box } as const

/** Adds a dish to the menu of a restaurant, or changes one. Without `item` it is a new dish. */
export function DishWindow({
  item,
  restaurantId = '',
  restaurants,
  brands,
  onClose,
  onSaved,
}: {
  item?: AdminItemDto
  restaurantId?: string
  restaurants: Choice[]
  brands: BrandDto[]
  onClose: () => void
  onSaved: () => Promise<unknown>
}) {
  const { run, busy, error } = useAction()
  const [form, setForm] = useState<DishForm>(() => (item ? dishToForm(item) : newDish(restaurantId)))
  const set: Set = (part) => setForm((now) => ({ ...now, ...part }))
  const isWaiting = Boolean(item?.pendingEdit)

  const submit = async () => {
    const saved = await run(async () => {
      await api(item ? `/items/${item.id}` : '/items', adminItemSchema, { method: item ? 'PUT' : 'POST', body: dishToBody(form) })
      await onSaved()
    })
    if (saved) onClose()
  }

  return (
    <Window
      wide
      title={item ? 'Edit Food' : 'Add Food'}
      note={item && item.approvalStatus !== 'approved' ? 'This dish is not approved. Saving it here does not approve it.' : 'What you save here works at once. It needs no approval.'}
      submit={item ? 'Save' : 'Add Food'}
      isBlocked={busy || isWaiting || (form.hasSizes && !form.sizes.length)}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      {isWaiting && <ActionError error="The restaurant's own change to this dish is waiting. Approve or reject it in Food Approvals first." />}
      <div className="grid gap-4 md:grid-cols-2">
        <RestaurantField
          value={form.restaurantId}
          options={item ? [{ id: item.restaurantId, name: item.restaurantName }] : restaurants}
          disabled={Boolean(item)}
          onChange={(id) => set({ restaurantId: id, categoryId: '', addonIds: [] })}
        />
        <Field label="Brand (optional)">
          <select value={form.brandId ?? ''} onChange={(e) => set({ brandId: e.target.value || null })} className={box}>
            <option value="">No brand</option>
            {brands.map((brand) => (
              <option key={brand.id} value={brand.id}>
                {brand.name}
                {brand.isActive ? '' : ' (switched off)'}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Food Name">
          <input required minLength={2} maxLength={120} value={form.name} onChange={(e) => set({ name: e.target.value })} className={box} />
        </Field>
        <Field label="Food Type">
          <select value={form.foodType} onChange={(e) => set({ foodType: e.target.value as ItemDto['foodType'] })} className={box}>
            {foodTypes.map((type) => (
              <option key={type} value={type}>
                {words(type)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {form.restaurantId && <MenuFields key={form.restaurantId} form={form} set={set} />}
      <PriceFields form={form} set={set} />
      <PackagingFields form={form} set={set} />
      <ServingFields form={form} set={set} />
      <div className={group}>
        <Chips label="Also suits" all={dietaryTags} chosen={form.dietaryTags} onChange={(tags) => set({ dietaryTags: tags })} />
        <Tick on={form.isAvailable} label="Available" onChange={(isAvailable) => set({ isAvailable })} />
        <Tick on={form.inStore99} label="Show in the 99 Store (the Store 99 page sets the highest price)" onChange={(inStore99) => set({ inStore99 })} />
        <Tick on={form.isRecommended} label="Recommended: shown first among the popular dishes" onChange={(isRecommended) => set({ isRecommended })} />
        <Tick on={form.isFreeDelivery} label="Free delivery, when every dish in the order has it" onChange={(isFreeDelivery) => set({ isFreeDelivery })} />
      </div>
      <Field label="Description">
        <textarea rows={3} maxLength={500} value={form.description} onChange={(e) => set({ description: e.target.value })} className={box} />
      </Field>
      <ImageField label="Food Image" folder="food/items" value={form.image} onChange={(image) => set({ image })} />
      <ActionError error={error} />
    </Window>
  )
}

/** What comes from the menu of the chosen restaurant: its categories and its add-ons. */
function MenuFields({ form, set }: { form: DishForm; set: Set }) {
  const { restaurantId } = form
  const state = useLoad(useCallback(() => api(`/menus/${restaurantId}`, ownerMenuSchema), [restaurantId]))
  return (
    <LoadState {...state}>
      {({ categories, addons }) => (
        <>
          <Field label="Category" note="The shared categories, and those of this restaurant.">
            <select required value={form.categoryId} onChange={(e) => set({ categoryId: e.target.value })} className={box}>
              <option value="">Select category</option>
              {categories
                .filter((category) => category.approvalStatus !== 'rejected')
                .map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                    {category.approvalStatus === 'approved' ? '' : ' (waiting for approval)'}
                  </option>
                ))}
            </select>
          </Field>
          {addons.length > 0 && (
            <div className={group}>
              <p className="font-semibold text-slate-800">Add-ons customers can choose with it</p>
              <div className="grid max-h-44 gap-2 overflow-y-auto sm:grid-cols-2">
                {addons.map((addon) => (
                  <Tick
                    key={addon.id}
                    on={form.addonIds.includes(addon.id)}
                    label={`${addon.name} ${rupees(addon.pricePaise)}${addon.approvalStatus === 'approved' ? '' : ' (not approved)'}`}
                    onChange={() => set({ addonIds: toggle(form.addonIds, addon.id) })}
                  />
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </LoadState>
  )
}

const gstChoices: [value: string, label: string, setting: boolean | null][] = [
  ['', "The restaurant's setting", null],
  ['yes', 'Price includes GST', true],
  ['no', 'GST is added to the price', false],
]

function PriceFields({ form, set }: { form: DishForm; set: Set }) {
  const setSize = (at: number, part: Partial<SizeForm>) => set({ sizes: form.sizes.map((size, index) => (index === at ? { ...size, ...part } : size)) })
  return (
    <div className={group}>
      <div className="grid gap-4 md:grid-cols-2">
        {!form.hasSizes && (
          <>
            <Field label="Price (₹)">
              <input {...money} required value={form.price} onChange={(e) => set({ price: e.target.value })} />
            </Field>
            <Field label="Price before the discount (₹, optional)" note="Shown struck through beside the price. It must be higher.">
              <input {...money} value={form.mrp} onChange={(e) => set({ mrp: e.target.value })} />
            </Field>
          </>
        )}
        <Field label="Least per order">
          <input {...whole} required value={form.min} onChange={(e) => set({ min: e.target.value })} />
        </Field>
        <Field label="Most per order">
          <input {...whole} placeholder="No limit" value={form.max} onChange={(e) => set({ max: e.target.value })} />
        </Field>
        <Field label="GST">
          <select
            value={gstChoices.find(([, , setting]) => setting === form.priceIncludesGst)?.[0]}
            onChange={(e) => set({ priceIncludesGst: gstChoices.find(([value]) => value === e.target.value)?.[2] ?? null })}
            className={box}
          >
            {gstChoices.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Tick
        on={form.hasSizes}
        label="Sell it in sizes (variants), such as Half and Full"
        onChange={(hasSizes) => set({ hasSizes, sizes: hasSizes && !form.sizes.length ? [newSize] : form.sizes })}
      />
      {form.hasSizes && (
        <div className="space-y-3">
          {form.sizes.map((size, at) => (
            // Sizes have no id of their own in the form, and they never change places.
            <div key={at} className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]">
              <Field label="Size">
                <input required maxLength={60} placeholder="Half" value={size.name} onChange={(e) => setSize(at, { name: e.target.value })} className={box} />
              </Field>
              <Field label="Price (₹)">
                <input {...money} required value={size.price} onChange={(e) => setSize(at, { price: e.target.value })} />
              </Field>
              <Field label="Least">
                <input {...whole} placeholder="As the dish" value={size.min} onChange={(e) => setSize(at, { min: e.target.value })} />
              </Field>
              <Field label="Most">
                <input {...whole} placeholder="As the dish" value={size.max} onChange={(e) => setSize(at, { max: e.target.value })} />
              </Field>
              <IconButton icon={Trash2} tone="red" label={`Remove size ${at + 1}`} onClick={() => set({ sizes: form.sizes.filter((_, index) => index !== at) })} />
            </div>
          ))}
          {form.sizes.length < 20 && (
            <button type="button" className={`${smallButton} inline-flex items-center gap-1`} onClick={() => set({ sizes: [...form.sizes, newSize] })}>
              <Plus className="size-3.5" /> Add size
            </button>
          )}
          <p className="text-xs text-slate-500">The customer chooses one size and pays its price. The dish is listed at the lowest one.</p>
        </div>
      )}
    </div>
  )
}

const PackagingFields = ({ form, set }: { form: DishForm; set: Set }) => (
  <div className={group}>
    <Tick on={form.hasPackaging} label="Charge for packaging on this dish" onChange={(hasPackaging) => set({ hasPackaging })} />
    {form.hasPackaging && (
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Packaging charge (₹)">
          <input {...money} required placeholder="e.g. 10" value={form.packaging} onChange={(e) => set({ packaging: e.target.value })} />
        </Field>
        <Field label="Per how many units">
          <input {...whole} required value={form.packagingUnits} onChange={(e) => set({ packagingUnits: e.target.value })} />
        </Field>
      </div>
    )}
    <p className="text-xs text-slate-500">Customers pay it only when Delivery &amp; Platform Fees lets restaurants set their own packaging charge.</p>
  </div>
)

const ServingFields = ({ form, set }: { form: DishForm; set: Set }) => (
  <div className={group}>
    <p className="font-semibold text-slate-800">When is this item served?</p>
    <Chips label="Days" none="Every day" all={weekdays} chosen={form.availableDays} onChange={(availableDays) => set({ availableDays })} />
    <Chips label="Meal time" none="All day" all={mealTimes} chosen={form.mealTimes} onChange={(times) => set({ mealTimes: times })} />
  </div>
)

/** Several choices of a short list. `none` is the button for "no limit"; choosing everything is the same. */
function Chips({
  label,
  none,
  all,
  chosen,
  onChange,
}: {
  label: string
  none?: string
  all: readonly string[]
  chosen: string[]
  onChange: (chosen: string[]) => void
}) {
  const chip = (isOn: boolean, onClick: () => void, children: ReactNode) => (
    <button
      key={String(children)}
      type="button"
      aria-pressed={isOn}
      onClick={onClick}
      className={`rounded-full border px-3.5 py-1.5 text-sm font-medium ${isOn ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'}`}
    >
      {children}
    </button>
  )
  const choose = (value: string) => {
    const next = toggle(chosen, value)
    onChange(none && next.length === all.length ? [] : next)
  }
  return (
    <div>
      <p className="mb-1.5 text-xs font-semibold text-slate-600">{label}</p>
      <div className="flex flex-wrap gap-2">
        {none && chip(!chosen.length, () => onChange([]), none)}
        {all.map((value) => chip(chosen.includes(value), () => choose(value), words(value)))}
      </div>
    </div>
  )
}
