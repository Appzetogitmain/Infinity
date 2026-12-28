import { useState } from 'react'
import type { ReactNode } from 'react'
import { ApiRequestError } from '@shared/contracts/http'
import { allergens, categoryNames, chewStrengths, kindOfCategory, lifeStageNames, lifeStages, productCategories, productInputSchema, productSchema, variantInputSchema } from '@shared/contracts/pet-care/shop'
import type { ProductCategory, ProductDto, ProductInput, VariantInput } from '@shared/contracts/pet-care/shop'
import { sizeNames, sizes, speciesNames } from '@shared/contracts/pet-care'
import type { OwnedProviderDto } from '@shared/contracts/pet-care/partner'
import { Plus } from 'lucide-react-native'
import { api } from '../../api'
import { Box, Button, Choices, Fill, Heading, Input, Link, Page, Row, Strong, Text, useSay } from '../../ui'
import { useBusy } from '../../useLoad'
import { variantLine } from './ShopProducts'
import { toGrams } from './model'
import { Check, PhotoField } from './parts'
import { whyOf } from './why'

const toggled = <T,>(list: readonly T[], one: T) => (list.includes(one) ? list.filter((other) => other !== one) : [...list, one])
const categoryOptions = productCategories.map((one) => [one, categoryNames[one]] as const)
const sizeOptions = sizes.map((one) => [one, sizeNames[one]] as const)
const stageOptions = lifeStages.map((one) => [one, lifeStageNames[one]] as const)
const allergenOptions = allergens.map((one) => [one, one.charAt(0).toUpperCase() + one.slice(1)] as const)
const chewNames: Record<(typeof chewStrengths)[number], string> = { light: 'Lightly', medium: 'Normally', strong: 'Strongly' }
const chewOptions = chewStrengths.map((one) => [one, chewNames[one]] as const)

/** "38.5" cm → 38.5. Undefined when it is not a length. */
const toCm = (typed: string, decimals: 0 | 1) => ((decimals ? /^\d{1,3}(\.\d)?$/ : /^\d{1,3}$/).test(typed.trim()) && Number(typed) > 0 ? Number(typed) : undefined)
/** Null: both boxes are empty. Undefined: something is wrong or missing. */
function rangeOf(from: string, to: string, read: (typed: string) => number | undefined) {
  if (!from.trim() && !to.trim()) return null
  const [min, max] = [read(from), read(to)]
  return min === undefined || max === undefined || max < min ? undefined : { max, min }
}
const emptyVariant = { barcode: '', colour: '', lengthFrom: '', lengthTo: '', name: '', neckFrom: '', neckTo: '', net: '', size: '', weightFrom: '', weightTo: '' }

/** Tells our team about a product that the shared list does not have. What has to be filled in depends on the category. */
export function SuggestPage({ path, provider, category: first, onBack, onDone }: { path: string; provider: OwnedProviderDto; category: ProductCategory | undefined; onBack: () => void; onDone: (product: ProductDto) => void }) {
  const say = useSay()
  const [category, setCategory] = useState<ProductCategory>(first ?? 'dry')
  const [values, setValues] = useState({ about: '', brand: '', ingredients: '', material: '', name: '', safetyNote: '', sizeGuide: '' })
  const [images, setImages] = useState<string[]>([])
  const [animals, setAnimals] = useState<ProductInput['species']>(provider.species.slice(0, 1))
  const [fits, setFits] = useState<ProductInput['sizes']>([])
  const [stages, setStages] = useState<ProductInput['stages']>([])
  const [contains, setContains] = useState<ProductInput['allergens']>([])
  const [chewStrength, setChew] = useState<ProductInput['chewStrength']>('')
  const [isWashable, setWashable] = useState(false)
  const [hasSmallParts, setSmallParts] = useState(false)
  const [variants, setVariants] = useState<VariantInput[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, run] = useBusy()
  const isFood = kindOfCategory(category) === 'food'
  const needsGuide = category === 'collar' || category === 'bed'

  const corrected = (name: string) => setErrors((now) => ({ ...now, [name]: '', all: '' }))
  const problem = (...names: string[]) => names.filter((name) => errors[name]).map((name) => <Text key={name} size="caption" tone="danger">{errors[name]}</Text>)
  const field = (name: keyof typeof values, label: string, more: Partial<Parameters<typeof Input>[0]> = {}) => (
    <Input label={label} value={values[name]} {...more} onChangeText={(next) => {
      setValues((now) => ({ ...now, [name]: next }))
      corrected(name)
    }} {...(errors[name] ? { error: errors[name] } : {})} />
  )
  const save = (isTyping: boolean) =>
    run(async () => {
      if (isTyping) return setErrors({ all: 'Tap "Add this one" first, or empty its boxes.' })
      const checked = productInputSchema.safeParse({
        about: values.about, brand: values.brand, category, images, name: values.name, safetyNote: values.safetyNote, sizes: fits, species: animals, stages, variants,
        ...(isFood ? { allergens: contains, ingredients: values.ingredients } : { chewStrength: category === 'toy' ? chewStrength : '', hasSmallParts, isWashable, material: values.material, sizeGuide: values.sizeGuide }),
      })
      if (!checked.success) return setErrors({ ...Object.fromEntries([...checked.error.issues].reverse().map(({ path: [key], message }) => [String(key), message])), all: 'Please correct the fields above.' })
      try {
        const product = await api(`${path}/shop/products`, productSchema, { body: checked.data, method: 'POST' })
        say('Our team looks at it. You can already write your price and stock.', 'success')
        onDone(product)
      } catch (e) {
        setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: whyOf(e) })
      }
    })

  return (
    <VariantEditor category={category} onVariants={(next) => {
      setVariants(next)
      corrected('variants')
      corrected('sizeGuide')
    }} variants={variants}>
      {(editor, isTyping) => (
        <Page onBack={onBack} title="New product">
          <Text tone="muted">Write it as it is on the pack. All sellers and customers see the same page of this product.</Text>
          <Choices label="What it is" onPress={(next) => {
            // The boxes of a size are others for each category, so sizes that were written before do not fit any more.
            if (next !== category && (kindOfCategory(next) !== kindOfCategory(category) || !isFood)) setVariants([])
            setCategory(next)
            setErrors({})
          }} options={categoryOptions} value={category} />
          {field('name', 'Name', { maxLength: 120, placeholder: isFood ? 'Adult chicken and rice' : 'Soft night collar' })}
          {field('brand', 'Brand', { maxLength: 60 })}
          {field('about', 'What it is like (optional)', { maxLength: 1000, multiline: true })}
          <PhotoField label="Photos of the product" onChange={setImages} photos={images} />
          {problem('images')}
          <Choices label="For these animals" onPress={(one) => {
            setAnimals((now) => toggled(now, one))
            corrected('species')
          }} options={provider.species.map((one) => [one, speciesNames[one]] as const)} value={animals} />
          {problem('species')}
          <Choices label="For these pet sizes. None: all sizes." onPress={(one) => setFits((now) => toggled(now, one))} options={sizeOptions} value={fits} />
          <Choices label="For this age. None: every age." onPress={(one) => setStages((now) => toggled(now, one))} options={stageOptions} value={stages} />

          {isFood ? (
            <>
              {field('ingredients', 'All ingredients, as printed on the pack', { maxLength: 2000, multiline: true })}
              <Choices label="It has some of this. Pets can be allergic to it." onPress={(one) => setContains((now) => toggled(now, one))} options={allergenOptions} value={contains} />
              {category === 'prescription' && <Text size="caption" tone="muted">Customers can buy it only with a note of their vet. You see the note with the order.</Text>}
            </>
          ) : (
            <>
              {field('material', 'Material (optional)', { maxLength: 120 })}
              {category === 'toy' && <Choices label="How strongly may the pet chew?" onPress={(one) => {
                setChew(one)
                corrected('chewStrength')
              }} options={chewOptions} value={chewStrength || undefined} />}
              {problem('chewStrength')}
              {field('sizeGuide', needsGuide ? 'Size guide: how to measure, and which size to take' : 'Size guide (optional)', { maxLength: 1000, multiline: true })}
              <Box>
                <Check label={category === 'bed' ? 'The cover can be washed' : 'It can be washed'} onChange={setWashable} value={isWashable} />
                <Check label="It has small parts. Small pets get a choking warning." onChange={setSmallParts} value={hasSmallParts} />
              </Box>
            </>
          )}
          {field('safetyNote', 'What to watch out for (optional)', { maxLength: 500, multiline: true })}
          {editor}
          {problem('variants', 'all')}
          <Button busy={busy} label="Send to our team" onPress={() => void save(isTyping)} />
        </Page>
      )}
    </VariantEditor>
  )
}

/** The sizes and colours, one after the other. Gives its part of the page, and whether one is half typed. */
function VariantEditor({ category, variants, onVariants, children }: { category: ProductCategory; variants: VariantInput[]; onVariants: (variants: VariantInput[]) => void; children: (editor: ReactNode, isTyping: boolean) => ReactNode }) {
  const [values, setValues] = useState(emptyVariant)
  const [image, setImage] = useState<string[]>([])
  const [error, setError] = useState('')
  const isFood = kindOfCategory(category) === 'food'
  const field = (name: keyof typeof values, label: string, more: Partial<Parameters<typeof Input>[0]> = {}) => (
    <Input label={label} value={values[name]} {...more} onChangeText={(next) => {
      setValues((now) => ({ ...now, [name]: next }))
      setError('')
    }} />
  )
  const range = (from: keyof typeof values, to: keyof typeof values, label: string, unit: string) => (
    <Row>
      <Fill>{field(from, `${label} from (${unit})`, { keyboardType: 'decimal-pad', maxLength: 6 })}</Fill>
      <Fill>{field(to, `to (${unit})`, { accessibilityLabel: `${label} to (${unit})`, keyboardType: 'decimal-pad', maxLength: 6 })}</Fill>
    </Row>
  )
  const add = () => {
    const netGrams = isFood ? toGrams(values.net) : null
    const neck = category === 'collar' ? rangeOf(values.neckFrom, values.neckTo, (typed) => toCm(typed, 1)) : null
    const lengthCm = category === 'bed' ? rangeOf(values.lengthFrom, values.lengthTo, (typed) => toCm(typed, 0)) : null
    const petGrams = isFood ? null : rangeOf(values.weightFrom, values.weightTo, toGrams)
    if (netGrams === undefined || (netGrams !== null && netGrams > 100_000)) return setError('Enter the weight of the pack in kg, such as 1.5.')
    if (category === 'collar' && !neck) return setError('Enter the smallest and the largest neck this size fits, in cm.')
    if (category === 'bed' && !lengthCm) return setError('Enter the shortest and the longest pet this size fits, in whole cm.')
    if (petGrams === undefined || (petGrams && petGrams.max > 1_000_000)) return setError('Enter both weights of the pet in kg, the smaller one first, or none.')
    const name = values.name.trim() || (isFood ? `${values.net.trim()} kg` : [values.colour.trim(), values.size.trim()].filter(Boolean).join(', '))
    const checked = variantInputSchema.safeParse({
      barcode: values.barcode, colour: values.colour, image: image[0] ?? '', lengthCm, name, neckMm: neck ? { max: Math.round(neck.max * 10), min: Math.round(neck.min * 10) } : null, netGrams, petGrams, size: values.size,
    })
    if (!checked.success) return setError(checked.error.issues[0]?.message ?? 'Please check these boxes.')
    if (variants.some((one) => one.name.toLowerCase() === checked.data.name.toLowerCase())) return setError(`${checked.data.name} is there already.`)
    if (variants.length >= 40) return setError('A product has at most 40 sizes and colours.')
    onVariants([...variants, checked.data])
    setValues(emptyVariant)
    setImage([])
    setError('')
  }
  // Only the boxes that show for this category: a hidden one could not be emptied.
  const shown: (keyof typeof values)[] = [
    'name', 'barcode', ...(isFood ? ['net'] as const : ['colour', 'size', 'weightFrom', 'weightTo'] as const),
    ...(category === 'collar' ? ['neckFrom', 'neckTo'] as const : category === 'bed' ? ['lengthFrom', 'lengthTo'] as const : []),
  ]
  const isTyping = shown.some((name) => values[name].trim() !== '') || image.length > 0
  return children(
    <>
      <Heading>{isFood ? 'Packs' : 'Sizes and colours'}</Heading>
      <Box>
        {variants.length === 0 && <Text tone="muted">{isFood ? 'Add each pack size. Each has its own price and stock.' : 'Add each size in each colour. Each has its own price and stock.'}</Text>}
        {variants.map((one) => (
          <Row key={one.name}>
            <Fill><Strong>{one.name}</Strong>{variantLine(one) !== '' && <Text size="caption" tone="muted">{variantLine(one)}</Text>}</Fill>
            <Link danger label="Remove" onPress={() => onVariants(variants.filter((other) => other !== one))} />
          </Row>
        ))}
      </Box>
      <Box>
        {isFood ? field('net', 'Weight of the pack (kg)', { keyboardType: 'decimal-pad', maxLength: 6, placeholder: '1.5' }) : (
          <Row>
            <Fill>{field('colour', 'Colour', { maxLength: 30, placeholder: 'Red' })}</Fill>
            <Fill>{field('size', 'Size', { maxLength: 20, placeholder: 'M' })}</Fill>
          </Row>
        )}
        {field('name', 'Name customers see (optional)', { maxLength: 60, placeholder: isFood ? '1.5 kg' : 'Red, M' })}
        {category === 'collar' && range('neckFrom', 'neckTo', 'Neck', 'cm')}
        {category === 'bed' && range('lengthFrom', 'lengthTo', 'Pet length', 'cm')}
        {!isFood && range('weightFrom', 'weightTo', 'Pet weight', 'kg')}
        {!isFood && <Text size="caption" tone="muted">The weight of the pet can be left empty.</Text>}
        {field('barcode', 'Barcode (optional)', { keyboardType: 'number-pad', maxLength: 14 })}
        <PhotoField label="Photo of this one (optional)" max={1} onChange={setImage} photos={image} />
        {error !== '' && <Text size="caption" tone="danger">{error}</Text>}
        <Button icon={Plus} label="Add this one" onPress={add} tone="soft" />
      </Box>
    </>,
    isTyping
  )
}
