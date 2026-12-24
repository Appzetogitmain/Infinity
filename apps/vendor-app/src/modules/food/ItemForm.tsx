import { useCallback, useState } from 'react'
import { Alert } from 'react-native'
import { itemInputSchema, itemSchema, ownerMenuSchema } from '@shared/contracts/food'
import type { ItemDto, ItemInput } from '@shared/contracts/food'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Choices, Failed, Link, Loading, Page, Strong, Button, Input, Text } from '../../ui'
import { messageOf, useLoad } from '../../useLoad'
import { CategoryForm } from './Menu'
import { inForm, toPaise } from './model'

const foodTypes = [['veg', 'Veg'], ['egg', 'Egg'], ['non_veg', 'Non-veg']] as const
const tags = [['jain', 'Jain'], ['vegan', 'Vegan']] as const
type Size = { name: string; price: string; from?: ItemInput['variants'][number] }
const flip = <T,>(list: readonly T[], value: T) => (list.includes(value) ? list.filter((x) => x !== value) : [...list, value])

/** A new dish, or a change to one. The admin checks both. */
export function ItemForm({ shopId, item, onBack }: { shopId: string; item: ItemDto | undefined; onBack: () => void }) {
  const base = `/food/partner/restaurants/${shopId}`
  const load = useCallback(() => api(`${base}/menu`, ownerMenuSchema), [base])
  const { data: menu, error: failed, reload } = useLoad(load)
  // A change that is still waiting is what the owner wants to continue with.
  const start = item?.pendingEdit ?? item

  const [name, setName] = useState(start?.name ?? '')
  const [description, setDescription] = useState(start?.description ?? '')
  const [price, setPrice] = useState(start ? inForm(start.pricePaise) : '')
  const [image, setImage] = useState(start?.image ?? '')
  const [categoryId, setCategory] = useState(start?.categoryId)
  const [foodType, setFoodType] = useState(start?.foodType)
  const [dietary, setDietary] = useState<readonly string[]>(start?.dietaryTags ?? [])
  const [addonIds, setAddons] = useState<readonly string[]>(start?.addonIds ?? [])
  const [sizes, setSizes] = useState<Size[]>(
    (start?.variants ?? []).map(({ name, pricePaise, minQuantity, maxQuantity }) => ({
      from: { maxQuantity, minQuantity, name, pricePaise },
      name,
      price: inForm(pricePaise),
    }))
  )
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (!menu) {
    return (
      <Page onBack={onBack} title="Dish">
        {failed ? <Failed error={failed} onRetry={() => void reload()} /> : <Loading />}
      </Page>
    )
  }

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await action()
      onBack()
    } catch (e) {
      setError(messageOf(e))
      setBusy(false)
    }
  }
  const save = () => {
    const variants = sizes.map((size) => ({ ...size.from, name: size.name, pricePaise: toPaise(size.price) }))
    // With sizes the customer pays the price of the size.
    const pricePaise = variants.length ? Math.min(...variants.map((v) => v.pricePaise ?? 0)) : toPaise(price)
    if (pricePaise === undefined || variants.some((v) => v.pricePaise === undefined)) {
      return setError('Enter a price, such as 120 or 120.50.')
    }
    if (!categoryId) return setError('Choose a category.')
    if (!foodType) return setError('Choose veg, egg or non-veg.')
    // Fields that have no input here, such as meal times, keep their value.
    const checked = itemInputSchema.safeParse({
      ...start, addonIds, categoryId, description, dietaryTags: dietary, foodType, image: image.trim(), name, pricePaise, variants,
    })
    if (!checked.success) return setError(checked.error.issues[0]?.message ?? '')
    void run(() => api(item ? `${base}/items/${item.id}` : `${base}/items`, itemSchema, { body: checked.data, method: item ? 'PUT' : 'POST' }))
  }
  const remove = () =>
    Alert.alert('Delete this dish?', name, [
      { style: 'cancel', text: 'Cancel' },
      { onPress: () => void run(() => api(`${base}/items/${item?.id}`, z.unknown(), { method: 'DELETE' })), style: 'destructive', text: 'Delete' },
    ])
  const setSize = (i: number, change: Partial<Size>) => setSizes(sizes.map((size, j) => (i === j ? { ...size, ...change } : size)))

  return (
    <Page onBack={onBack} title={item ? 'Change dish' : 'New dish'}>
      <Text tone="muted">An admin checks this before customers see it.</Text>
      <Input label="Dish name" maxLength={120} onChangeText={setName} value={name} />
      <Input label="Description" maxLength={500} multiline onChangeText={setDescription} value={description} />
      <Choices label="Type" onPress={setFoodType} options={foodTypes} value={foodType} />
      <Choices label="Also" onPress={(tag) => setDietary(flip(dietary, tag))} options={tags} value={dietary as readonly ('jain' | 'vegan')[]} />
      <Choices label="Category" onPress={setCategory} options={menu.categories.map(({ id, name }) => [id, name] as const)} value={categoryId} />
      {adding ? (
        <CategoryForm
          base={base}
          onSaved={async (id) => {
            await reload()
            setCategory(id)
            setAdding(false)
          }}
        />
      ) : (
        <Link label="+ New category" onPress={() => setAdding(true)} />
      )}

      {sizes.length === 0 && <Input keyboardType="decimal-pad" label="Price (₹)" onChangeText={setPrice} value={price} />}
      {sizes.map((size, i) => (
        <Box key={i}>
          <Input label={`Size ${i + 1}`} maxLength={60} onChangeText={(text) => setSize(i, { name: text })} placeholder="Half, Full..." value={size.name} />
          <Input keyboardType="decimal-pad" label={`Price of size ${i + 1} (₹)`} onChangeText={(text) => setSize(i, { price: text })} value={size.price} />
          <Link danger label="Remove this size" onPress={() => setSizes(sizes.filter((_, j) => j !== i))} />
        </Box>
      ))}
      {sizes.length < 20 && <Link label="+ Add a size" onPress={() => setSizes([...sizes, { name: '', price: '' }])} />}

      {menu.addons.length > 0 && (
        <Choices
          label="Add-ons the customer can choose"
          onPress={(id) => setAddons(flip(addonIds, id))}
          options={menu.addons.map((addon) => [addon.id, addon.name] as const)}
          value={addonIds}
        />
      )}
      <Input autoCapitalize="none" keyboardType="url" label="Photo link, starts with https:// (optional)" maxLength={500} onChangeText={setImage} value={image} />
      {error !== '' && <Text tone="danger">{error}</Text>}
      <Button disabled={busy} label="Save dish" onPress={save} />
      {item && <Link danger disabled={busy} label="Delete dish" onPress={remove} />}
      {item && <Strong>{item.isAvailable ? 'In stock' : 'Out of stock'}</Strong>}
    </Page>
  )
}
