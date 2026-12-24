import { useCallback, useState } from 'react'
import { Alert, Image, Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import { addonInputSchema, addonSchema, categoryInputSchema, foodCategorySchema, ownerMenuSchema } from '@shared/contracts/food'
import type { ItemDto } from '@shared/contracts/food'
import { Boxes, UtensilsCrossed } from 'lucide-react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import { colors, fs, shadow } from '../../theme'
import { Box, Button, Choices, Empty, Failed, Fill, Input, Link, Loading, Row, Text, Toggle } from '../../ui'
import { messageOf, useLoad } from '../../useLoad'
import { inForm, rupees, toPaise } from './model'

type Addon = z.infer<typeof addonSchema>
const Approval = ({ of }: { of: Pick<ItemDto, 'approvalStatus' | 'rejectionReason'> & { pendingEdit: unknown } }) =>
  of.approvalStatus === 'rejected' || of.rejectionReason ? (
    <Text size="caption" tone="danger">Refused: {of.rejectionReason}</Text>
  ) : of.approvalStatus === 'pending' ? (
    <Text size="caption" tone="muted">Waiting for an admin. Customers cannot see it yet.</Text>
  ) : of.pendingEdit ? (
    <Text size="caption" tone="muted">Your change waits for an admin.</Text>
  ) : null

/** Dishes by category, with a switch for in stock. */
export function Menu({ shopId, onOpen }: { shopId: string; onOpen: (item?: ItemDto) => void }) {
  const base = `/food/partner/restaurants/${shopId}`
  const load = useCallback(() => api(`${base}/menu`, ownerMenuSchema), [base])
  const { data: menu, error, reload } = useLoad(load)
  const [editing, setEditing] = useState<Addon | 'new'>()
  const [view, setView] = useState<'categories' | 'items' | 'addons'>('categories')
  const [categoryId, setCategory] = useState<string>()
  const [kind, setKind] = useState<'all' | 'veg' | 'nonveg'>('all')
  const [query, setQuery] = useState('')

  if (!menu) return error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />

  const change = async (action: () => Promise<unknown>) => {
    try {
      await action()
    } catch (e) {
      Alert.alert('Could not save', messageOf(e))
    }
    await reload()
  }
  const setAvailable = (path: string, isAvailable: boolean) =>
    void change(() => api(`${base}${path}`, z.unknown(), { body: { isAvailable }, method: 'PATCH' }))

  const q = query.trim().toLowerCase()
  const items = menu.items.filter(
    (item) =>
      (!categoryId || item.categoryId === categoryId) &&
      (kind === 'all' || (kind === 'veg' ? item.foodType === 'veg' : item.foodType !== 'veg')) &&
      item.name.toLowerCase().includes(q)
  )
  const category = menu.categories.find(({ id }) => id === categoryId)

  return (
    <>
      <View style={styles.segment}>
        {([['categories', 'Categories'], ['items', 'Items'], ['addons', 'Add-ons']] as const).map(([id, label]) => (
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: view === id }}
            key={id}
            onPress={() => { setView(id); setCategory(undefined) }}
            style={[styles.segmentButton, view === id && styles.segmentOn]}
          >
            <NativeText style={[styles.segmentText, view === id && styles.segmentTextOn]}>{label}</NativeText>
          </Pressable>
        ))}
      </View>

      {view === 'categories' && (
        <>
          <View style={styles.grid}>
            {menu.categories
              .map((c) => ({ ...c, items: menu.items.filter((item) => item.categoryId === c.id) }))
              .filter((c) => c.items.length > 0 || c.restaurantId !== null)
              .map((c) => {
                const photo = c.image || c.items.find((item) => item.image)?.image
                return (
                  <Pressable accessibilityRole="button" key={c.id} onPress={() => { setCategory(c.id); setView('items') }} style={styles.tile}>
                    {photo ? <Image source={{ uri: photoUrl(photo) }} style={styles.tilePhoto} /> : <View style={[styles.tilePhoto, styles.noPhoto]}><UtensilsCrossed color={colors.primary} size={28} /></View>}
                    <NativeText numberOfLines={1} style={styles.name}>{c.name}</NativeText>
                    <NativeText style={styles.sub}>{c.items.length} {c.items.length === 1 ? 'item' : 'items'}</NativeText>
                  </Pressable>
                )
              })}
          </View>
          {menu.items.length === 0 && <Empty icon={UtensilsCrossed}>No dishes yet. Add one under Items. An admin checks it before customers see it.</Empty>}
          <CategoryForm base={base} onSaved={async () => reload()} />
        </>
      )}

      {view === 'items' && (
        <>
          <Button label="+ New item" onPress={() => onOpen()} />
          <Input label="Search food items" onChangeText={setQuery} value={query} />
          <Choices label="Show" onPress={setKind} options={[['all', `All (${menu.items.length})`], ['veg', 'Veg'], ['nonveg', 'Non-Veg']] as const} value={kind} />
          {category && <Link label={`Only ${category.name}. Show all`} onPress={() => setCategory(undefined)} />}
          {items.length === 0 && <Empty icon={UtensilsCrossed}>{menu.items.length ? 'No item matches.' : 'No items yet.'}</Empty>}
          {items.map((item) => (
            <Box key={item.id}>
              <Row>
                <Pressable accessibilityLabel={`Edit ${item.name}`} accessibilityRole="button" onPress={() => onOpen(item)} style={styles.item}>
                  {item.image ? <Image source={{ uri: photoUrl(item.image) }} style={styles.thumb} /> : <View style={[styles.thumb, styles.noPhoto]}><UtensilsCrossed color={colors.primary} size={22} /></View>}
                  <Fill>
                    <NativeText numberOfLines={2} style={styles.name}>{item.name}</NativeText>
                    {item.description !== '' && <NativeText numberOfLines={1} style={styles.sub}>{item.description}</NativeText>}
                    <NativeText style={styles.price}>
                      {item.variants.length ? `From ${rupees(Math.min(...item.variants.map((v) => v.pricePaise)))}` : rupees(item.pricePaise)}
                    </NativeText>
                    <Approval of={item} />
                  </Fill>
                </Pressable>
                <Toggle label={`${item.name} in stock`} onChange={(on) => setAvailable(`/items/${item.id}`, on)} value={item.isAvailable} />
              </Row>
            </Box>
          ))}
        </>
      )}

      {view === 'addons' && (
        <>
          {menu.addons.length === 0 && <Empty icon={Boxes}>No add-ons yet.</Empty>}
          {menu.addons.map((addon) => (
            <Box key={addon.id}>
              <Row>
                <Fill>
                  <Link label={addon.name} onPress={() => setEditing(addon)} />
                  <Text size="caption">{rupees(addon.pricePaise)}{addon.isAvailable ? '' : ' · Out of stock'}</Text>
                  <Approval of={addon} />
                </Fill>
                <Toggle label={`${addon.name} in stock`} onChange={(on) => setAvailable(`/addons/${addon.id}`, on)} value={addon.isAvailable} />
              </Row>
            </Box>
          ))}
          {editing ? (
            <AddonForm
              addon={editing === 'new' ? undefined : editing}
              base={base}
              key={editing === 'new' ? 'new' : editing.id}
              onClose={(changed) => {
                setEditing(undefined)
                if (changed) void reload()
              }}
            />
          ) : (
            <Button label="+ Add an add-on" onPress={() => setEditing('new')} />
          )}
        </>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  segment: { backgroundColor: colors.surfaceLight, borderRadius: 22, flexDirection: 'row', padding: 4 },
  segmentButton: { alignItems: 'center', borderRadius: 18, flex: 1, height: 36, justifyContent: 'center' },
  segmentOn: { backgroundColor: colors.deep },
  segmentText: { color: colors.textSecondary, fontSize: fs.secondary, fontWeight: '600' },
  segmentTextOn: { color: colors.white },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 20, borderWidth: 1, padding: 10, width: '47%', ...shadow },
  tilePhoto: { aspectRatio: 1.2, borderRadius: 14, width: '100%' },
  noPhoto: { alignItems: 'center', backgroundColor: colors.soft, justifyContent: 'center' },
  item: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 12 },
  thumb: { borderRadius: 14, height: 76, width: 76 },
  name: { color: colors.text, fontSize: fs.body, fontWeight: '600', marginTop: 2 },
  sub: { color: colors.textSecondary, fontSize: fs.label },
  price: { color: colors.text, fontSize: fs.card, fontWeight: '600', marginTop: 4 },
})

function AddonForm({ addon, base, onClose }: { addon: Addon | undefined; base: string; onClose: (changed: boolean) => void }) {
  const start = addon?.pendingEdit ?? addon
  const [name, setName] = useState(start?.name ?? '')
  const [price, setPrice] = useState(start ? inForm(start.pricePaise) : '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await action()
      onClose(true)
    } catch (e) {
      setError(messageOf(e))
      setBusy(false)
    }
  }
  const save = () => {
    const pricePaise = toPaise(price)
    if (pricePaise === undefined) return setError('Enter a price, such as 20 or 20.50.')
    const checked = addonInputSchema.safeParse({ name, pricePaise })
    if (!checked.success) return setError(checked.error.issues[0]?.message ?? '')
    void run(() =>
      api(addon ? `${base}/addons/${addon.id}` : `${base}/addons`, addonSchema, { body: checked.data, method: addon ? 'PUT' : 'POST' })
    )
  }
  return (
    <Box>
      <Input label="Add-on name" maxLength={60} onChangeText={setName} value={name} />
      <Input keyboardType="decimal-pad" label="Add-on price (₹)" onChangeText={setPrice} value={price} />
      {error !== '' && <Text tone="danger">{error}</Text>}
      <Button disabled={busy} label="Save add-on" onPress={save} />
      {addon && (
        <Link danger label="Delete add-on" onPress={() => void run(() => api(`${base}/addons/${addon.id}`, z.unknown(), { method: 'DELETE' }))} />
      )}
      <Link label="Close" onPress={() => onClose(false)} />
    </Box>
  )
}

/** A category only this restaurant uses. */
export function CategoryForm({ base, onSaved }: { base: string; onSaved: (id: string) => Promise<void> }) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const save = async () => {
    const checked = categoryInputSchema.safeParse({ name })
    if (!checked.success) return setError(checked.error.issues[0]?.message ?? '')
    try {
      const { id } = await api(`${base}/categories`, foodCategorySchema, { body: checked.data, method: 'POST' })
      await onSaved(id)
    } catch (e) {
      setError(messageOf(e))
    }
  }
  return (
    <Box>
      <Input label="New category" maxLength={60} onChangeText={setName} value={name} />
      {error !== '' && <Text tone="danger">{error}</Text>}
      <Link label="Add category" onPress={() => void save()} />
    </Box>
  )
}
