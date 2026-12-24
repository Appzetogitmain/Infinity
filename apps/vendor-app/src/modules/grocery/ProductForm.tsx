import { useCallback, useState } from 'react'
import { Image, StyleSheet } from 'react-native'
import { categorySchema, productSchema } from '@shared/contracts/grocery'
import type { ProductDto } from '@shared/contracts/grocery'
import { removedProductSchema, storeProductInputSchema } from '@shared/contracts/grocery/partner'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import { Box, Button, Choices, Failed, Fill, Input, Link, Loading, Page, Row, Strong, Text, Toggle } from '../../ui'
import { messageOf } from '../../useLoad'
import { useLive } from './live'
import { inForm, toPaise, toStock } from './model'

const categoriesSchema = z.array(categorySchema)
const loadCategories = () => api('/grocery/partner/categories', categoriesSchema)
const MAX_PACKS = 10
/** One pack size as it is typed. `id` is kept so that a changed pack keeps its place in customers' carts. */
type Pack = { id?: string; key: number; label: string; price: string; mrp: string; stock: string }
const blank = (key: number): Pack => ({ key, label: '', mrp: '', price: '', stock: '' })

/** A new product, or a change to one, with its pack sizes. Customers see it at once. */
export function ProductForm({ storeId, product, onBack }: { storeId: string; product: ProductDto | undefined; onBack: () => void }) {
  const base = `/grocery/partner/stores/${storeId}/products`
  const { data: categories, error: failed, reload } = useLive(loadCategories)

  const [name, setName] = useState(product?.name ?? '')
  const [brand, setBrand] = useState(product?.brand ?? '')
  const [description, setDescription] = useState(product?.description ?? '')
  const [image, setImage] = useState(product?.image ?? '')
  const [categoryId, setCategory] = useState(product?.categoryId)
  const [isAvailable, setAvailable] = useState(product?.isAvailable ?? true)
  const [packs, setPacks] = useState<Pack[]>(
    product
      ? product.packs.map(({ id, label, pricePaise, mrpPaise, stock }, key) => ({
          id,
          key,
          label,
          mrp: mrpPaise ? inForm(mrpPaise) : '',
          price: inForm(pricePaise),
          stock: stock === null ? '' : String(stock),
        }))
      : [blank(0)]
  )
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [note, setNote] = useState('')

  const run = useCallback(
    async (action: () => Promise<unknown>) => {
      setBusy(true)
      setError('')
      try {
        await action()
        onBack()
      } catch (e) {
        setError(messageOf(e))
        setBusy(false)
      }
    },
    [onBack]
  )

  if (!categories) {
    return (
      <Page onBack={onBack} title="Product">
        {failed ? <Failed error={failed} onRetry={() => void reload()} /> : <Loading />}
      </Page>
    )
  }

  const chosen = categories.find(({ id }) => id === categoryId)
  const mainId = chosen?.parentId ?? chosen?.id
  const mains = categories.filter(({ parentId }) => parentId === null)
  const subs = categories.filter(({ parentId }) => parentId !== null && parentId === mainId)

  const save = () => {
    if (name.trim().length < 2) return setError('Enter the product name.')
    if (!categoryId) return setError('Choose a category.')
    const rows = packs.map((pack) => ({
      ...(pack.id ? { id: pack.id } : {}),
      label: pack.label,
      mrpPaise: pack.mrp.trim() ? toPaise(pack.mrp) : 0,
      pricePaise: toPaise(pack.price),
      stock: toStock(pack.stock),
    }))
    if (rows.some((row) => !row.label.trim() || !row.pricePaise)) return setError('Every pack size needs a name and a price.')
    if (rows.some((row) => row.mrpPaise === undefined)) return setError('Enter the MRP like 120 or 120.50, or leave it empty.')
    if (rows.some((row) => row.stock === undefined)) return setError('Stock is a whole number. Leave it empty when you do not count it.')
    const checked = storeProductInputSchema.safeParse({ brand, categoryId, description, image: image.trim(), isAvailable, name, packs: rows })
    if (!checked.success) {
      const issue = checked.error.issues[0]
      return setError(issue?.path[0] === 'image' ? 'The photo link must start with https://' : issue?.message ?? 'Please check the form.')
    }
    void run(() => api(product ? `${base}/${product.id}` : base, productSchema, { body: checked.data, method: product ? 'PUT' : 'POST' }))
  }

  const remove = async () => {
    setBusy(true)
    setError('')
    try {
      const { deleted } = await api(`${base}/${product?.id}`, removedProductSchema, { method: 'DELETE' })
      if (deleted) return onBack()
      // It is part of earlier orders, so the server kept it and stopped selling it.
      setAvailable(false)
      setNote('This product was ordered before, so it stays in your list. It is switched off and customers no longer see it.')
    } catch (e) {
      setError(messageOf(e))
    }
    setRemoving(false)
    setBusy(false)
  }
  const setPack = (key: number, change: Partial<Pack>) => setPacks(packs.map((pack) => (pack.key === key ? { ...pack, ...change } : pack)))
  const photo = image.trim()

  return (
    <Page onBack={onBack} title={product ? 'Edit product' : 'New product'}>
      <Input label="Product name" maxLength={120} onChangeText={setName} value={name} />
      <Choices label="Category" onPress={setCategory} options={mains.map(({ id, name: label }) => [id, label] as const)} value={mainId} />
      {subs.length > 0 && (
        <Choices label="Sub-category (optional)" onPress={(id) => setCategory(id === categoryId ? mainId : id)} options={subs.map(({ id, name: label }) => [id, label] as const)} value={categoryId} />
      )}
      {mains.length === 0 && <Text tone="danger">There are no categories yet. An admin has to add them first.</Text>}
      <Input label="Brand (optional)" maxLength={60} onChangeText={setBrand} value={brand} />
      <Input label="Description (optional)" maxLength={500} multiline onChangeText={setDescription} value={description} />

      <Strong>Pack sizes</Strong>
      {packs.map((pack, i) => (
        <Box key={pack.key}>
          <Input label={`Pack size ${i + 1}, such as 500 g`} maxLength={40} onChangeText={(text) => setPack(pack.key, { label: text })} value={pack.label} />
          <Input keyboardType="decimal-pad" label="Selling price (₹)" maxLength={9} onChangeText={(text) => setPack(pack.key, { price: text })} value={pack.price} />
          <Input keyboardType="decimal-pad" label="MRP (₹, optional)" maxLength={9} onChangeText={(text) => setPack(pack.key, { mrp: text })} value={pack.mrp} />
          <Input keyboardType="number-pad" label="Stock. Empty is not counted." maxLength={6} onChangeText={(text) => setPack(pack.key, { stock: text })} value={pack.stock} />
          {packs.length > 1 && <Link danger label="Remove this pack size" onPress={() => setPacks(packs.filter(({ key }) => key !== pack.key))} />}
        </Box>
      ))}
      {packs.length < MAX_PACKS && (
        <Link label="+ Add a pack size" onPress={() => setPacks([...packs, blank(Math.max(...packs.map(({ key }) => key)) + 1)])} />
      )}

      <Input autoCapitalize="none" keyboardType="url" label="Photo link, starts with https:// (optional)" maxLength={500} onChangeText={setImage} value={image} />
      {/^(https:\/\/|\/files\/)\S+$/.test(photo) && <Image accessibilityLabel="Product photo" source={{ uri: photoUrl(photo) }} style={styles.photo} />}
      <Box>
        <Row>
          <Fill>
            <Strong>{isAvailable ? 'Available' : 'Not available'}</Strong>
            <Text size="caption" tone="muted">{isAvailable ? 'Customers can order it.' : 'Customers do not see it.'}</Text>
          </Fill>
          <Toggle label="Available" onChange={setAvailable} value={isAvailable} />
        </Row>
      </Box>

      {note !== '' && <Text>{note}</Text>}
      {error !== '' && <Text tone="danger">{error}</Text>}
      <Button disabled={busy} label={product ? 'Save changes' : 'Add product'} onPress={save} />
      {product &&
        (removing ? (
          <Box>
            <Strong>Delete {product.name}?</Strong>
            <Text tone="muted">A product that was ordered before is switched off instead.</Text>
            <Button disabled={busy} label="Delete product" onPress={() => void remove()} />
            <Link label="Keep it" onPress={() => setRemoving(false)} />
          </Box>
        ) : (
          <Link danger disabled={busy} label="Delete product" onPress={() => setRemoving(true)} />
        ))}
    </Page>
  )
}

const styles = StyleSheet.create({
  photo: { alignSelf: 'center', aspectRatio: 1, borderRadius: 16, width: 160 },
})
