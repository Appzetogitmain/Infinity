import { useState } from 'react'
import { Image, StyleSheet, View } from 'react-native'
import { categoryInputSchema, dietaryTags, foodCategorySchema, itemInputSchema, itemSchema, mealTimes } from '@shared/contracts/food'
import type { ItemDto, ItemInput, Weekday } from '@shared/contracts/food'
import { ApiRequestError } from '@shared/contracts/http'
import { Trash2 } from 'lucide-react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import { Box, Button, Card, Choices, Input, Link, Loading, Page, Sheet, Text, useSay } from '../../ui'
import { messageOf, useBusy } from '../../useLoad'
import type { OwnerMenu } from './Home'
import { flip, inForm, rupees, toCount, toPaise, weekdays } from './model'

type Meal = (typeof mealTimes)[number]
type Diet = (typeof dietaryTags)[number]
type Size = { name: string; price: string; min: string; max: string }
/** The form as the owner types it. Prices are in rupees here and become paise when it is sent. */
type Form = {
  name: string
  description: string
  image: string
  categoryId: string | undefined
  foodType: ItemInput['foodType'] | undefined
  dietary: readonly Diet[]
  price: string
  mrp: string
  gst: 'shop' | 'yes' | 'no'
  min: string
  max: string
  packaging: string
  packagingUnits: string
  days: readonly Weekday[]
  meals: readonly Meal[]
  sizes: readonly Size[]
  addonIds: readonly string[]
}
type Errors = Record<string, string>

const foodTypes = [['veg', 'Veg'], ['egg', 'Egg'], ['non_veg', 'Non-veg']] as const
const diets = [['jain', 'Jain'], ['vegan', 'Vegan']] as const
const gstChoices = [['shop', 'As the restaurant'], ['yes', 'Included in the price'], ['no', 'Added on top']] as const
const dayChoices = weekdays.map((day) => [day, day.slice(0, 3)] as const)
const mealChoices = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['snacks', 'Snacks'], ['dinner', 'Dinner'], ['late_night', 'Late night']] as const

const money = (paise: number) => (paise > 0 ? inForm(paise) : '')
const count = (value: number | null) => (value ? String(value) : '')

function startOf(from: ItemDto | ItemInput | undefined, categoryId: string | undefined): Form {
  return {
    addonIds: from?.addonIds ?? [],
    categoryId: from?.categoryId ?? categoryId,
    days: weekdays.filter((day) => from?.availableDays.includes(day)),
    description: from?.description ?? '',
    dietary: dietaryTags.filter((tag) => from?.dietaryTags.includes(tag)),
    foodType: from?.foodType,
    gst: from?.priceIncludesGst == null ? 'shop' : from.priceIncludesGst ? 'yes' : 'no',
    image: from?.image ?? '',
    max: count(from?.maxQuantity ?? 0),
    meals: mealTimes.filter((meal) => from?.mealTimes.includes(meal)),
    min: String(from?.minQuantity ?? 1),
    mrp: money(from?.mrpPaise ?? 0),
    name: from?.name ?? '',
    packaging: money(from?.packagingPaise ?? 0),
    packagingUnits: String(from?.packagingUnits ?? 1),
    price: from ? inForm(from.pricePaise) : '',
    sizes: (from?.variants ?? []).map((size) => ({ max: count(size.maxQuantity), min: count(size.minQuantity), name: size.name, price: inForm(size.pricePaise) })),
  }
}

/** The field of the form that shows an error the contract or the server gives for one of its own names. */
const fieldOf: Record<string, string> = { maxQuantity: 'max', minQuantity: 'min', mrpPaise: 'mrp', packagingPaise: 'packaging', pricePaise: 'price', variants: 'sizes' }
/** Said in place of what the contract says, where that would not help the owner. */
const plain: Record<string, string> = {
  foodType: 'Choose veg, egg or non-veg.',
  image: 'The photo must be a link that starts with https://.',
  packagingUnits: 'Enter a whole number, 1 or more.',
}

/** What the API takes, or the fields that are wrong. */
function read(form: Form): { input: ItemInput } | { errors: Errors } {
  const errors: Errors = {}
  const blank = (text: string) => text.trim() === ''
  const variants = form.sizes.map((size) => ({
    maxQuantity: blank(size.max) ? null : toCount(size.max),
    minQuantity: blank(size.min) ? null : toCount(size.min, 1),
    name: size.name,
    pricePaise: toPaise(size.price),
  }))
  if (variants.some((size) => size.pricePaise === undefined)) errors.sizes = 'Every size needs a price, such as 90 or 90.50.'
  else if (variants.some((size) => size.minQuantity === undefined || size.maxQuantity === undefined)) errors.sizes = 'The least and the most per order must be whole numbers.'
  // With sizes the customer pays the price of the size, and the dish is listed at its lowest one.
  const pricePaise = variants.length ? Math.min(...variants.map((size) => size.pricePaise ?? 0)) : toPaise(form.price)
  const mrpPaise = blank(form.mrp) ? 0 : toPaise(form.mrp)
  const minQuantity = blank(form.min) ? 1 : toCount(form.min, 1)
  const maxQuantity = blank(form.max) ? 0 : toCount(form.max)
  const packagingPaise = blank(form.packaging) ? 0 : toPaise(form.packaging)
  const packagingUnits = blank(form.packagingUnits) ? 1 : toCount(form.packagingUnits, 1)
  if (pricePaise === undefined) errors.price = 'Enter a price, such as 120 or 120.50.'
  if (mrpPaise === undefined) errors.mrp = 'Enter a price, such as 150, or leave it empty.'
  if (minQuantity === undefined) errors.min = 'Enter a whole number, 1 or more.'
  if (maxQuantity === undefined) errors.max = 'Enter a whole number, or leave it empty for no limit.'
  if (packagingPaise === undefined) errors.packaging = 'Enter an amount, such as 10, or leave it empty.'
  if (packagingUnits === undefined) errors.packagingUnits = plain.packagingUnits!
  if (!form.categoryId) errors.categoryId = 'Choose a category.'
  if (!form.foodType) errors.foodType = plain.foodType!
  if (Object.keys(errors).length) return { errors }

  const checked = itemInputSchema.safeParse({
    addonIds: form.addonIds,
    availableDays: form.days,
    categoryId: form.categoryId,
    description: form.description,
    dietaryTags: form.dietary,
    foodType: form.foodType,
    image: form.image.trim(),
    maxQuantity,
    mealTimes: form.meals,
    minQuantity,
    mrpPaise,
    name: form.name,
    packagingPaise,
    packagingUnits,
    priceIncludesGst: form.gst === 'shop' ? null : form.gst === 'yes',
    pricePaise,
    variants,
  })
  if (checked.success) return { input: checked.data }
  for (const issue of checked.error.issues) {
    const name = String(issue.path[0] ?? 'all')
    const field = fieldOf[name] ?? name
    errors[field] ??= plain[field] ?? issue.message
  }
  return { errors }
}

/**
 * A new dish, or a change to one, with every field the API takes: name, category, veg mark, price, price before a discount,
 * sizes, add-ons, photo, limits per order, packaging, and the days and meal times it is served.
 * An admin checks both. Until then customers keep seeing the dish as it was.
 */
export function ItemForm({ shopId, item, categoryId, menu, onBack, onSaved }: {
  shopId: string
  item: ItemDto | undefined
  /** The category a new dish starts in. */
  categoryId?: string | undefined
  menu: OwnerMenu | undefined
  onBack: () => void
  /** Reads the menu again. */
  onSaved: () => Promise<unknown>
}) {
  const base = `/food/partner/restaurants/${shopId}`
  const say = useSay()
  // A change that is still waiting is what the owner wants to continue with.
  const [form, setForm] = useState(() => startOf(item?.pendingEdit ?? item, categoryId))
  const [errors, setErrors] = useState<Errors>({})
  const [isDeleting, setDeleting] = useState(false)
  const [busy, run] = useBusy()
  const set = (change: Partial<Form>) => setForm((now) => ({ ...now, ...change }))
  const setSize = (at: number, change: Partial<Size>) => set({ sizes: form.sizes.map((size, i) => (i === at ? { ...size, ...change } : size)) })

  if (!menu) {
    return (
      <Page onBack={onBack} title="Dish">
        <Loading />
      </Page>
    )
  }

  const send = (action: () => Promise<unknown>, done: string) =>
    void run(async () => {
      try {
        await action()
        await onSaved()
        say(done, 'success')
        onBack()
      } catch (e) {
        const fields = e instanceof ApiRequestError ? (e.fieldErrors ?? {}) : {}
        setErrors({ ...Object.fromEntries(Object.entries(fields).map(([name, text]) => [fieldOf[name] ?? name, text])), all: messageOf(e) })
        setDeleting(false)
      }
    })
  const save = () => {
    const result = read(form)
    if ('errors' in result) {
      setErrors({ all: 'Some fields need a correction. They are marked in red.', ...result.errors })
      return say('Some fields need a correction.')
    }
    setErrors({})
    send(
      () => api(item ? `${base}/items/${item.id}` : `${base}/items`, itemSchema, { body: result.input, method: item ? 'PUT' : 'POST' }),
      item?.approvalStatus === 'approved' ? 'Your change was sent for approval.' : 'The dish was sent for approval.'
    )
  }

  const image = form.image.trim()
  const canPreview = image.startsWith('https://') || image.startsWith('/files/public/')
  // A category that is switched off stays in the list only for the dish that is in it.
  const categories = menu.categories.filter((each) => each.isActive || each.id === form.categoryId)
  const isLive = item?.approvalStatus === 'approved'

  return (
    <Page
      bar={<Button busy={busy} label={isLive ? 'Send the change for approval' : 'Send for approval'} onPress={save} />}
      onBack={onBack}
      overlay={
        item && isDeleting ? (
          <Sheet onClose={() => setDeleting(false)} title={`Delete ${item.name}?`}>
            <Text tone="muted">Customers will no longer see this dish. Orders that already have it are not changed.</Text>
            <Button busy={busy} icon={Trash2} label="Delete the dish" onPress={() => send(() => api(`${base}/items/${item.id}`, z.unknown(), { method: 'DELETE' }), 'Deleted.')} tone="danger" />
            <Link disabled={busy} label="Keep the dish" onPress={() => setDeleting(false)} />
          </Sheet>
        ) : undefined
      }
      title={item ? 'Change the dish' : 'New dish'}
    >
      <Text size="caption" tone="muted">
        {isLive
          ? 'Customers keep seeing the dish as it is until an admin approves your change. The stock switch works at once.'
          : 'An admin checks the dish before customers see it.'}
      </Text>
      {item?.rejectionReason ? <Text tone="danger">{isLive ? 'Your last change was rejected' : 'Rejected'}: {item.rejectionReason}</Text> : null}

      <Card title="The dish">
        <Input error={errors.name} label="Name" maxLength={120} onChangeText={(name) => set({ name })} placeholder="Paneer Butter Masala" value={form.name} />
        <Input error={errors.description} label="Description (optional)" maxLength={500} multiline onChangeText={(description) => set({ description })} placeholder="What is in it and how it is made" value={form.description} />
        <Choices label="Veg or non-veg" onPress={(foodType) => set({ foodType })} options={foodTypes} value={form.foodType} />
        {errors.foodType ? <Text size="caption" tone="danger">{errors.foodType}</Text> : null}
        <Choices label="Also (optional)" onPress={(tag) => set({ dietary: flip(form.dietary, tag) })} options={diets} value={form.dietary} />
      </Card>

      <Card title="Category">
        {categories.length > 0 && (
          <Choices label="Where customers find it" onPress={(id) => set({ categoryId: id })} options={categories.map(({ id, name }) => [id, name] as const)} value={form.categoryId} />
        )}
        {errors.categoryId ? <Text size="caption" tone="danger">{errors.categoryId}</Text> : null}
        <NewCategory base={base} onAdded={async (id) => {
          await onSaved()
          set({ categoryId: id })
        }} />
      </Card>

      <Card title="Price">
        {form.sizes.length === 0 ? (
          <Input error={errors.price} keyboardType="decimal-pad" label="Price (₹)" maxLength={9} onChangeText={(price) => set({ price })} placeholder="180" value={form.price} />
        ) : (
          <Text size="caption" tone="muted">With sizes, the customer chooses one and pays its price.</Text>
        )}
        {form.sizes.map((size, i) => (
          <Box key={i}>
            <View style={styles.pair}>
              <View style={styles.fill}>
                <Input accessibilityLabel={`Name of size ${i + 1}`} label={`Size ${i + 1}`} maxLength={60} onChangeText={(name) => setSize(i, { name })} placeholder="Half" value={size.name} />
              </View>
              <View style={styles.fill}>
                <Input accessibilityLabel={`Price of size ${i + 1} in rupees`} keyboardType="decimal-pad" label="Price (₹)" maxLength={9} onChangeText={(price) => setSize(i, { price })} placeholder="90" value={size.price} />
              </View>
            </View>
            <View style={styles.pair}>
              <View style={styles.fill}>
                <Input accessibilityLabel={`Least of size ${i + 1} per order`} keyboardType="number-pad" label="Least per order" maxLength={3} onChangeText={(min) => setSize(i, { min })} placeholder="As the dish" value={size.min} />
              </View>
              <View style={styles.fill}>
                <Input accessibilityLabel={`Most of size ${i + 1} per order`} keyboardType="number-pad" label="Most per order" maxLength={3} onChangeText={(max) => setSize(i, { max })} placeholder="As the dish" value={size.max} />
              </View>
            </View>
            <Link danger label={`Remove size ${i + 1}`} onPress={() => set({ sizes: form.sizes.filter((_, at) => at !== i) })} />
          </Box>
        ))}
        {errors.sizes ? <Text size="caption" tone="danger">{errors.sizes}</Text> : null}
        {form.sizes.length < 20 && (
          <Link label={form.sizes.length ? '+ Add another size' : '+ Sell it in sizes, such as Half and Full'} onPress={() => set({ sizes: [...form.sizes, { max: '', min: '', name: '', price: '' }] })} />
        )}
        <Input error={errors.mrp} keyboardType="decimal-pad" label="Price before discount (₹, optional)" maxLength={9} onChangeText={(mrp) => set({ mrp })} placeholder="Shown struck through" value={form.mrp} />
        <Choices label="GST" onPress={(gst) => set({ gst })} options={gstChoices} value={form.gst} />
      </Card>

      <Card title="Photo">
        {canPreview && <Image accessibilityIgnoresInvertColors accessibilityLabel="The photo of the dish" source={{ uri: photoUrl(image) }} style={styles.photo} />}
        <Input autoCapitalize="none" autoCorrect={false} error={errors.image} keyboardType="url" label="Photo link, starts with https:// (optional)" maxLength={500} onChangeText={(text) => set({ image: text })} value={form.image} />
        <Text size="caption" tone="muted">Choosing a photo from the phone is not possible yet. Paste the link of a photo that is already online.</Text>
      </Card>

      <Card title="Add-ons">
        {menu.addons.length > 0 ? (
          <Choices
            label="Extras the customer can add to this dish"
            onPress={(id) => set({ addonIds: flip(form.addonIds, id) })}
            options={menu.addons.map((addon) => [addon.id, `${addon.name} ${rupees(addon.pricePaise)}${addon.approvalStatus === 'approved' ? '' : ' (not approved yet)'}`] as const)}
            value={form.addonIds}
          />
        ) : (
          <Text size="caption" tone="muted">You have no add-ons yet. Add them under Menu, Add-ons, then choose them here.</Text>
        )}
        {errors.addonIds ? <Text size="caption" tone="danger">{errors.addonIds}</Text> : null}
      </Card>

      <Card title="Limits and packaging">
        <View style={styles.pair}>
          <View style={styles.fill}>
            <Input error={errors.min} keyboardType="number-pad" label="Least per order" maxLength={3} onChangeText={(min) => set({ min })} placeholder="1" value={form.min} />
          </View>
          <View style={styles.fill}>
            <Input error={errors.max} keyboardType="number-pad" label="Most per order" maxLength={3} onChangeText={(max) => set({ max })} placeholder="No limit" value={form.max} />
          </View>
        </View>
        <View style={styles.pair}>
          <View style={styles.fill}>
            <Input error={errors.packaging} keyboardType="decimal-pad" label="Packaging charge (₹)" maxLength={9} onChangeText={(packaging) => set({ packaging })} placeholder="None" value={form.packaging} />
          </View>
          <View style={styles.fill}>
            <Input error={errors.packagingUnits} keyboardType="number-pad" label="Charged once for every" maxLength={3} onChangeText={(packagingUnits) => set({ packagingUnits })} placeholder="1" value={form.packagingUnits} />
          </View>
        </View>
        <Text size="caption" tone="muted">The packaging charge is used only when Infinity lets restaurants set their own. "Every 2" charges it once for each 2 of this dish.</Text>
      </Card>

      <Card title="When it is served">
        <Choices label="Days. None chosen: every day" onPress={(day) => set({ days: flip(form.days, day) })} options={dayChoices} value={form.days} />
        <Choices label="Meal times. None chosen: all day" onPress={(meal) => set({ meals: flip(form.meals, meal) })} options={mealChoices} value={form.meals} />
      </Card>

      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}
      {item && <Link danger disabled={busy} label="Delete this dish" onPress={() => setDeleting(true)} />}
    </Page>
  )
}

/** A category only this restaurant uses, added without leaving the form. */
function NewCategory({ base, onAdded }: { base: string; onAdded: (id: string) => Promise<void> }) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [isOpen, setOpen] = useState(false)
  const [busy, run] = useBusy()
  const save = () => {
    const checked = categoryInputSchema.safeParse({ name })
    if (!checked.success) return setError(checked.error.issues[0]?.message ?? 'Enter a name.')
    void run(async () => {
      try {
        const { id } = await api(`${base}/categories`, foodCategorySchema, { body: checked.data, method: 'POST' })
        await onAdded(id)
        setName('')
        setError('')
        setOpen(false)
      } catch (e) {
        setError(messageOf(e))
      }
    })
  }
  if (!isOpen) return <Link label="+ New category" onPress={() => setOpen(true)} />
  return (
    <Box>
      <Input error={error} label="New category" maxLength={60} onChangeText={setName} placeholder="Starters" value={name} />
      <Button busy={busy} label="Add the category" onPress={save} tone="soft" />
      <Link disabled={busy} label="Cancel" onPress={() => setOpen(false)} />
    </Box>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pair: { alignItems: 'flex-start', flexDirection: 'row', gap: 10 },
  photo: { borderRadius: 14, height: 150, width: '100%' },
})
