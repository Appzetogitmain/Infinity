import { useState, type ReactNode } from 'react'
import { Trash2 } from 'lucide-react'
import { sizeNames, sizes, species, speciesNames } from '@shared/contracts/pet-care'
import {
  adminProductSchema, allergens, categoryNames, chewStrengths, kindOfCategory, lifeStageNames, lifeStages, productCategories, productInputSchema, type AdminProduct, type ProductCategory,
} from '@shared/contracts/pet-care/shop'
import { ActionError, box, Field, IconButton, ImageField, plainButton, useAction, Window } from '../../../admin/look'
import { api } from './parts'

/* The form keeps what is typed. A neck and a length are typed in cm, and a weight in kg. */
type Range = [string, string]
type VariantDraft = { key: string; id?: string; name: string; colour: string; size: string; barcode: string; image: string; kilos: string; neck: Range; weight: Range; length: Range }
const typed = (range: { min: number; max: number } | null, by: number): Range => (range ? [String(range.min / by), String(range.max / by)] : ['', ''])
const number = (value: string, by: number) => (value.trim() === '' ? null : Math.round(Number(value) * by))
/** A range with one end missing is wrong, so it is sent as it is and the contract says so. */
const rangeOf = ([min, max]: Range, by: number) => (min.trim() === '' && max.trim() === '' ? null : { min: number(min, by), max: number(max, by) })

const emptyVariant = (): VariantDraft => ({ key: crypto.randomUUID(), name: '', colour: '', size: '', barcode: '', image: '', kilos: '', neck: ['', ''], weight: ['', ''], length: ['', ''] })
const variantsOf = (product?: AdminProduct): VariantDraft[] =>
  product?.variants.map(({ id, name, colour, size, barcode, image, netGrams, neckMm, petGrams, lengthCm }) => ({
    key: id, id, name, colour, size, barcode, image, kilos: netGrams ? String(netGrams / 1000) : '', neck: typed(neckMm, 10), weight: typed(petGrams, 1000), length: typed(lengthCm, 1),
  })) ?? [emptyVariant()]

const blank = {
  category: 'dry' as ProductCategory, name: '', brand: '', about: '', images: [] as string[], species: [] as AdminProduct['species'], sizes: [] as AdminProduct['sizes'], stages: [] as AdminProduct['stages'],
  ingredients: '', allergens: [] as AdminProduct['allergens'], material: '', chewStrength: '' as AdminProduct['chewStrength'], isWashable: false, hasSmallParts: false, sizeGuide: '', safetyNote: '',
}
type Draft = typeof blank
const draftOf = (product?: AdminProduct): Draft =>
  product ? (Object.fromEntries(Object.keys(blank).map((key) => [key, product[key as keyof Draft]])) as Draft) : blank

const Problem = ({ text }: { text?: string }) => (text ? <p role="alert" className="text-xs text-rose-600">{text}</p> : null)
/** Several of a few words. */
function Choices<T extends string>({ label, note, all, names, value, onChange }: { label: string; note?: string; all: readonly T[]; names?: Record<T, string>; value: T[]; onChange: (value: T[]) => void }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-slate-700">{label}</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {all.map((one) => (
          <label key={one} className="flex items-center gap-2">
            <input type="checkbox" className="size-4" checked={value.includes(one)} onChange={(e) => onChange(e.target.checked ? [...value, one] : value.filter((other) => other !== one))} />
            {names?.[one] ?? one.charAt(0).toUpperCase() + one.slice(1)}
          </label>
        ))}
      </div>
      {note && <p className="text-xs text-slate-500">{note}</p>}
    </fieldset>
  )
}

/** Adds a product that is approved at once, or changes one. */
export function ProductForm({ product, onClose, onSaved }: { product?: AdminProduct; onClose: () => void; onSaved: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [draft, setDraft] = useState(() => draftOf(product))
  const [variants, setVariants] = useState(() => variantsOf(product))
  const [problems, setProblems] = useState<Record<string, string>>({})
  const set = (change: Partial<Draft>) => setDraft((before) => ({ ...before, ...change }))
  const setVariant = (key: string, change: Partial<VariantDraft>) => setVariants((all) => all.map((one) => (one.key === key ? { ...one, ...change } : one)))
  const { category } = draft
  const isFood = kindOfCategory(category) === 'food'

  const save = async () => {
    const input = productInputSchema.safeParse({
      ...draft,
      variants: variants.map(({ id, name, colour, size, barcode, image, kilos, neck, weight, length }) => ({
        id, name, colour, size, barcode, image, netGrams: isFood ? number(kilos, 1000) : null, neckMm: category === 'collar' ? rangeOf(neck, 10) : null,
        petGrams: rangeOf(weight, 1000), lengthCm: category === 'bed' ? rangeOf(length, 1) : null,
      })),
    })
    if (!input.success) {
      const found: Record<string, string> = {}
      for (const { path, message } of input.error.issues) {
        const isSize = path[0] === 'variants' && typeof path[1] === 'number'
        const words = !isSize ? message : path[2] === 'netGrams' ? 'Enter the weight of the pack.' : path.length > 3 ? 'Fill in both ends of the range with numbers above 0.' : message
        found[isSize ? `variant${path[1] as number}` : String(path[0])] ??= words
      }
      return setProblems(found)
    }
    setProblems({})
    const isSaved = await run(async () => {
      await api(product ? `/shop/products/${product.id}` : '/shop/products', adminProductSchema, { method: product ? 'PUT' : 'POST', body: input.data })
      await onSaved()
    })
    if (isSaved) onClose()
  }

  const line = (label: string, key: 'name' | 'brand' | 'material', maxLength: number, note?: string) => (
    <div className="space-y-1">
      <Field label={label} note={note}><input value={draft[key]} maxLength={maxLength} onChange={(e) => set({ [key]: e.target.value })} className={box} /></Field>
      <Problem text={problems[key]} />
    </div>
  )
  const area = (label: string, key: 'about' | 'ingredients' | 'sizeGuide' | 'safetyNote', maxLength: number, note?: string) => (
    <div className="space-y-1">
      <Field label={label} note={note}><textarea rows={3} value={draft[key]} maxLength={maxLength} onChange={(e) => set({ [key]: e.target.value })} className={box} /></Field>
      <Problem text={problems[key]} />
    </div>
  )
  const tick = (label: string, key: 'isWashable' | 'hasSmallParts') => (
    <label className="flex items-center gap-2"><input type="checkbox" className="size-4" checked={draft[key]} onChange={(e) => set({ [key]: e.target.checked })} />{label}</label>
  )

  return (
    <Window
      wide title={product ? 'Edit Product' : 'Add Product'} note={product ? 'All sellers of this product share the change.' : 'It is in the shop as soon as a seller puts a price on it.'}
      onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Save Product'} isBlocked={busy}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Kind" note="Medicines are not sold here.">
          <select value={category} onChange={(e) => set({ category: e.target.value as ProductCategory })} className={box}>
            {productCategories.map((one) => <option key={one} value={one}>{categoryNames[one]}</option>)}
          </select>
        </Field>
        {line('Brand', 'brand', 60)}
      </div>
      {line('Name', 'name', 120)}
      {area('About', 'about', 1000)}
      <div className="grid gap-4 sm:grid-cols-3">
        {[...draft.images, ...(draft.images.length < 6 ? [''] : [])].map((image, index) => (
          <ImageField
            key={image || `new${draft.images.length}`} label={image ? `Photo ${index + 1}` : 'Add a photo'} folder="pet-care/products" value={image}
            onChange={(path) => setDraft((before) => ({ ...before, images: image ? before.images.flatMap((one) => (one !== image ? one : path || [])) : [...new Set([...before.images, path])] }))}
          />
        ))}
      </div>
      <Problem text={problems.images} />
      <Choices label="Animals" all={species} names={speciesNames} value={draft.species} onChange={(value) => set({ species: value })} />
      <Problem text={problems.species} />
      <Choices label="Breed sizes" note="Choose none when it is for all." all={sizes} names={sizeNames} value={draft.sizes} onChange={(value) => set({ sizes: value })} />
      <Choices label="Ages" note="Choose none when it is for all." all={lifeStages} names={lifeStageNames} value={draft.stages} onChange={(value) => set({ stages: value })} />
      {isFood ? (
        <>
          {area('Ingredients', 'ingredients', 2000, 'As printed on the pack. Allergies of a pet are compared with these words.')}
          <Choices label="Allergens in it" all={allergens} value={draft.allergens} onChange={(value) => set({ allergens: value })} />
        </>
      ) : (
        <>
          {line('Material', 'material', 120)}
          {category === 'toy' && (
            <div className="space-y-1">
              <Field label="How strongly the pet may chew">
                <select value={draft.chewStrength} onChange={(e) => set({ chewStrength: e.target.value as Draft['chewStrength'] })} className={box}>
                  <option value="">Choose</option>
                  {chewStrengths.map((one) => <option key={one} value={one}>{one.charAt(0).toUpperCase() + one.slice(1)}</option>)}
                </select>
              </Field>
              <Problem text={problems.chewStrength} />
            </div>
          )}
          <div className="flex flex-wrap gap-6">{tick('Can be washed', 'isWashable')}{tick('Has small parts (shows a choking warning for small pets)', 'hasSmallParts')}</div>
          {area('Size guide', 'sizeGuide', 1000, 'How to measure the pet. Collars and beds need it.')}
        </>
      )}
      {area('Safety note', 'safetyNote', 500)}

      <h3 className="pt-2 text-base font-bold text-slate-900">Sizes, weights and colours</h3>
      <p className="text-slate-500">Each has its own price and stock at every seller. One that a seller sells cannot be removed.</p>
      <Problem text={problems.variants} />
      {variants.map((one, index) => (
        <VariantFields key={one.key} variant={one} number={index + 1} category={category} problem={problems[`variant${index}`]} onChange={(change) => setVariant(one.key, change)}
          onRemove={variants.length > 1 ? () => setVariants((all) => all.filter(({ key }) => key !== one.key)) : undefined}
        />
      ))}
      {variants.length < 40 && <button type="button" className={plainButton} onClick={() => setVariants((all) => [...all, emptyVariant()])}>Add a size</button>}
      <ActionError error={error} />
    </Window>
  )
}

type VariantProps = { variant: VariantDraft; number: number; category: ProductCategory; problem?: string; onChange: (change: Partial<VariantDraft>) => void; onRemove?: () => void }
function VariantFields({ variant: v, number, category, problem, onChange, onRemove }: VariantProps) {
  const line = (label: string, key: 'name' | 'colour' | 'size' | 'barcode', maxLength: number, placeholder = '') => (
    <Field label={label}><input value={v[key]} maxLength={maxLength} placeholder={placeholder} onChange={(e) => onChange({ [key]: e.target.value })} className={box} /></Field>
  )
  const range = (label: string, key: 'neck' | 'weight' | 'length'): ReactNode => (
    <div className="space-y-2">
      <p className="text-sm font-medium text-slate-700">{label}</p>
      <div className="flex items-center gap-2">
        <input aria-label={`${label}, from`} type="number" min={0} step="any" placeholder="From" value={v[key][0]} onChange={(e) => onChange({ [key]: [e.target.value, v[key][1]] })} className={box} />
        <input aria-label={`${label}, to`} type="number" min={0} step="any" placeholder="To" value={v[key][1]} onChange={(e) => onChange({ [key]: [v[key][0], e.target.value] })} className={box} />
      </div>
    </div>
  )
  return (
    <div className="space-y-4 rounded-xl border border-slate-200 p-4">
      <div className="flex items-center justify-between">
        <p className="font-semibold text-slate-900">Size {number}</p>
        {onRemove && <IconButton icon={Trash2} tone="red" label={`Remove size ${number}`} onClick={onRemove} />}
      </div>
      <Problem text={problem} />
      <div className="grid gap-4 sm:grid-cols-3">
        {line('Name', 'name', 60, kindOfCategory(category) === 'food' ? '3 kg' : 'Red, medium')}
        {line('Barcode', 'barcode', 14)}
        {kindOfCategory(category) === 'food' ? (
          <Field label="Weight of the pack (kg)"><input type="number" min={0} step="any" value={v.kilos} onChange={(e) => onChange({ kilos: e.target.value })} className={box} /></Field>
        ) : (
          <>{line('Colour', 'colour', 30)}{line('Size', 'size', 20, 'M')}</>
        )}
        {category === 'collar' && range('Neck (cm)', 'neck')}
        {category === 'bed' && range('Length of the pet (cm)', 'length')}
        {range('Weight of the pet (kg)', 'weight')}
      </div>
      <ImageField label="Photo of this size" folder="pet-care/products" value={v.image} onChange={(image) => onChange({ image })} />
    </div>
  )
}
