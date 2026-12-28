import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import { addonInputSchema, addonSchema, categoryInputSchema, foodCategorySchema } from '@shared/contracts/food'
import type { FoodCategoryDto, ItemDto } from '@shared/contracts/food'
import { Boxes, LayoutGrid, Pencil, Plus, Trash2, UtensilsCrossed } from 'lucide-react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import { colors, fs, shadow } from '../../theme'
import { Button, Choices, Empty, Failed, Fill, Heading, Input, Link, Loading, Page, Row, SearchBox, Segment, Sheet, Strong, Tag, Text, Thumb, Toggle, useSay, VegMark } from '../../ui'
import { messageOf, useBusy } from '../../useLoad'
import type { OwnerMenu } from './Home'
import { approvalOf, inFilter, inForm, matches, menuFilters, percentOff, priceOf, rupees, toPaise } from './model'
import type { MenuFilter } from './model'

type Addon = z.infer<typeof addonSchema>
type Section = 'items' | 'categories' | 'addons'
type Open = { kind: 'addon'; addon?: Addon } | { kind: 'category'; category?: FoodCategoryDto }

const Approval = ({ of }: { of: Parameters<typeof approvalOf>[0] }) => {
  const badge = approvalOf(of)
  return badge ? <Tag label={badge.label} tone={badge.tone} /> : null
}

/**
 * The menu: dishes by category with a switch for in stock, the categories, and the add-ons.
 * A stock switch works at once and goes back, with a message, when the server refuses.
 * A new dish, add-on or change waits for an admin, and says so on its card.
 */
export function Menu({ action, shopId, menu, error, onReload, onChange, onOpen }: {
  /** The button at the right end of the title. */
  action: ReactNode
  shopId: string
  menu: OwnerMenu | undefined
  error: string | undefined
  onReload: () => Promise<unknown>
  /** Changes the menu on screen before the server answers. */
  onChange: (next: (menu: OwnerMenu) => OwnerMenu) => void
  /** Opens the form of a dish. Without a dish it is a new one, in `categoryId` when that is given. */
  onOpen: (item?: ItemDto, categoryId?: string) => void
}) {
  const base = `/food/partner/restaurants/${shopId}`
  const say = useSay()
  const [view, setView] = useState<Section>('items')
  const [filter, setFilter] = useState<MenuFilter>('all')
  const [query, setQuery] = useState('')
  const [categoryId, setCategory] = useState<string>()
  const [open, setOpen] = useState<Open>()
  const changing = useRef(new Set<string>()) // one stock change for a dish at a time

  if (!menu) {
    return (
      <Page action={action} flush title="Menu">
        {error ? <Failed error={error} onRetry={() => void onReload()} /> : <Loading />}
      </Page>
    )
  }

  const setAvailable = async (kind: 'items' | 'addons', id: string, name: string, isAvailable: boolean) => {
    if (changing.current.has(id)) return
    changing.current.add(id)
    const flag = <T extends { id: string; isAvailable: boolean }>(rows: T[], value: boolean) => rows.map((row) => (row.id === id ? { ...row, isAvailable: value } : row))
    const show = (value: boolean) =>
      onChange((now) => (kind === 'items' ? { ...now, items: flag(now.items, value) } : { ...now, addons: flag(now.addons, value) }))
    show(isAvailable)
    try {
      await api(`${base}/${kind}/${id}`, z.unknown(), { body: { isAvailable }, method: 'PATCH' })
    } catch (e) {
      show(!isAvailable)
      say(`${name} was not changed. ${messageOf(e)}`)
    }
    changing.current.delete(id)
    void onReload()
  }

  const q = query.trim()
  const category = menu.categories.find(({ id }) => id === categoryId)
  const shown = menu.items.filter((item) => (!category || item.categoryId === category.id) && inFilter(item, filter) && matches(item, q))
  // Dishes stand under their category, in the order the categories have for customers.
  const groups = menu.categories
    .map((each) => ({ category: each, items: shown.filter((item) => item.categoryId === each.id) }))
    .filter((group) => group.items.length > 0)
  const tiles = menu.categories
    .map((each) => ({ ...each, items: menu.items.filter((item) => item.categoryId === each.id) }))
    .filter((each) => each.items.length > 0 || each.restaurantId !== null)
  const addons = menu.addons.filter((addon) => addon.name.toLowerCase().includes(q.toLowerCase()))
  const offCount = menu.items.filter((item) => !item.isAvailable).length
  const close = () => setOpen(undefined)

  return (
    <Page
      action={action}
      float={
        <Pressable
          accessibilityRole="button"
          onPress={() => (view === 'items' ? onOpen(undefined, categoryId) : setOpen(view === 'addons' ? { kind: 'addon' } : { kind: 'category' }))}
          style={({ pressed }) => [styles.add, pressed && styles.pressed]}
        >
          <Plus color={colors.white} size={18} />
          <NativeText style={styles.addText}>{view === 'items' ? 'Add a dish' : view === 'addons' ? 'Add an add-on' : 'Add a category'}</NativeText>
        </Pressable>
      }
      flush
      onRefresh={onReload}
      overlay={
        open?.kind === 'addon' ? (
          <AddonSheet addon={open.addon} base={base} key={open.addon?.id ?? 'new'} onClose={close} onSaved={onReload} />
        ) : open?.kind === 'category' ? (
          <CategorySheet base={base} category={open.category} key={open.category?.id ?? 'new'} onClose={close} onSaved={onReload} />
        ) : undefined
      }
      tail={view === 'items' ? <Choices inBar label="Show" onPress={setFilter} options={menuFilters} value={filter} /> : undefined}
      title="Menu"
    >
      <Segment
        onChange={setView}
        options={[['items', 'Dishes', menu.items.length], ['categories', 'Categories'], ['addons', 'Add-ons', menu.addons.length]] as const}
        value={view}
      />
      {error && <Text size="caption" tone="danger">{error}</Text>}

      {view === 'items' && (
        <>
          <SearchBox label="Search dishes" onChange={setQuery} value={query} />
          {category && <Link label={`Only ${category.name}. Show every category`} onPress={() => setCategory(undefined)} />}
          {offCount > 0 && filter === 'all' && !q && (
            <Link label={`${offCount} ${offCount === 1 ? 'dish is' : 'dishes are'} out of stock. Show ${offCount === 1 ? 'it' : 'them'}`} onPress={() => setFilter('out')} />
          )}
          {shown.length === 0 && (
            <Empty icon={UtensilsCrossed}>
              {menu.items.length === 0 ? 'No dishes yet. Add your first dish: an admin checks it before customers see it.' : 'No dish matches. Try another word or filter.'}
            </Empty>
          )}
          {groups.map((group) => (
            <View key={group.category.id} style={styles.group}>
              <Heading>{`${group.category.name} (${group.items.length})`}</Heading>
              {group.items.map((item) => (
                <Dish item={item} key={item.id} onOpen={() => onOpen(item)} onStock={(on) => void setAvailable('items', item.id, item.name, on)} />
              ))}
            </View>
          ))}
        </>
      )}

      {view === 'categories' && (
        <>
          {tiles.length === 0 && <Empty icon={LayoutGrid}>No categories yet. A dish goes into a category, such as Starters or Desserts.</Empty>}
          <View style={styles.grid}>
            {tiles.map((each) => {
              const photo = each.image || each.items.find((item) => item.image)?.image || ''
              const isOwn = each.restaurantId !== null
              return (
                <View key={each.id} style={styles.tile}>
                  <Pressable
                    accessibilityLabel={`${each.name}, ${each.items.length} ${each.items.length === 1 ? 'dish' : 'dishes'}. Show them`}
                    accessibilityRole="button"
                    onPress={() => {
                      setCategory(each.id)
                      setFilter('all')
                      setView('items')
                    }}
                    style={styles.tileBody}
                  >
                    <Thumb icon={UtensilsCrossed} image={photoUrl(photo)} size={56} />
                    <NativeText numberOfLines={2} style={styles.name}>{each.name}</NativeText>
                    <NativeText style={styles.sub}>{each.items.length} {each.items.length === 1 ? 'dish' : 'dishes'}</NativeText>
                    {!each.isActive && <Tag label="Hidden" tone="warning" />}
                    {isOwn && <Approval of={each} />}
                  </Pressable>
                  {isOwn && (
                    <Pressable accessibilityLabel={`Change the category ${each.name}`} accessibilityRole="button" hitSlop={8} onPress={() => setOpen({ category: each, kind: 'category' })} style={styles.edit}>
                      <Pencil color={colors.accent} size={14} />
                    </Pressable>
                  )}
                </View>
              )
            })}
          </View>
          <Text size="caption" tone="muted">Categories without a pencil are shared by every restaurant and are kept by Infinity.</Text>
        </>
      )}

      {view === 'addons' && (
        <>
          <SearchBox label="Search add-ons" onChange={setQuery} value={query} />
          {addons.length === 0 && (
            <Empty icon={Boxes}>{menu.addons.length === 0 ? 'No add-ons yet. An add-on is an extra a customer can add to a dish, such as extra cheese.' : 'No add-on matches.'}</Empty>
          )}
          {addons.map((addon) => (
            <View key={addon.id} style={styles.card}>
              <Pressable accessibilityLabel={`Change ${addon.name}`} accessibilityRole="button" onPress={() => setOpen({ addon, kind: 'addon' })} style={styles.cardBody}>
                <Fill>
                  <NativeText numberOfLines={2} style={styles.name}>{addon.name}</NativeText>
                  <NativeText style={styles.price}>{rupees(addon.pricePaise)}</NativeText>
                  <Approval of={addon} />
                </Fill>
              </Pressable>
              <Stock isOn={addon.isAvailable} name={addon.name} onChange={(on) => void setAvailable('addons', addon.id, addon.name, on)} />
            </View>
          ))}
        </>
      )}
    </Page>
  )
}

/** The stock switch with its word under it. */
function Stock({ name, isOn, onChange }: { name: string; isOn: boolean; onChange: (isOn: boolean) => void }) {
  return (
    <View style={styles.stock}>
      <Toggle label={`${name} in stock`} onChange={onChange} value={isOn} />
      <NativeText style={[styles.stockText, !isOn && styles.stockOff]}>{isOn ? 'In stock' : 'Out of stock'}</NativeText>
    </View>
  )
}

/** A dish: photo, veg mark, name, price with the price before a discount, sizes, add-ons, what the admin said, and the stock switch. */
function Dish({ item, onOpen, onStock }: { item: ItemDto; onOpen: () => void; onStock: (isOn: boolean) => void }) {
  const off = percentOff(item)
  const extras = [
    item.variants.length ? item.variants.map((size) => `${size.name} ${rupees(size.pricePaise)}`).join(' · ') : '',
    item.addonIds.length ? `${item.addonIds.length} ${item.addonIds.length === 1 ? 'add-on' : 'add-ons'}` : '',
  ].filter(Boolean)
  return (
    <View style={styles.card}>
      <Pressable accessibilityLabel={`Change ${item.name}`} accessibilityRole="button" onPress={onOpen} style={styles.cardBody}>
        <View style={!item.isAvailable && styles.dim}>
          <Thumb icon={UtensilsCrossed} image={photoUrl(item.image)} size={68} />
        </View>
        <Fill>
          <View style={styles.nameRow}>
            <View style={styles.mark}>
              <VegMark type={item.foodType} />
            </View>
            <NativeText numberOfLines={2} style={[styles.name, styles.fill]}>{item.name}</NativeText>
          </View>
          {item.description !== '' && <NativeText numberOfLines={1} style={styles.sub}>{item.description}</NativeText>}
          <View style={styles.priceRow}>
            <NativeText style={styles.price}>{priceOf(item)}</NativeText>
            {off > 0 && <NativeText style={styles.was}>{rupees(item.mrpPaise)}</NativeText>}
            {off > 0 && <Tag label={`${off}% off`} tone="success" />}
          </View>
          {extras.length > 0 && <NativeText numberOfLines={2} style={styles.sub}>{extras.join(' · ')}</NativeText>}
          <Approval of={item} />
        </Fill>
      </Pressable>
      <Stock isOn={item.isAvailable} name={item.name} onChange={onStock} />
    </View>
  )
}

/** A new add-on, or a change to one. An admin checks both. Deleting asks once more. */
function AddonSheet({ addon, base, onClose, onSaved }: { addon: Addon | undefined; base: string; onClose: () => void; onSaved: () => Promise<unknown> }) {
  // A change that is still waiting is what the owner wants to continue with.
  const start = addon?.pendingEdit ?? addon
  const say = useSay()
  const [name, setName] = useState(start?.name ?? '')
  const [price, setPrice] = useState(start ? inForm(start.pricePaise) : '')
  const [error, setError] = useState('')
  const [isDeleting, setDeleting] = useState(false)
  const [busy, run] = useBusy()

  const send = (action: () => Promise<unknown>, done: string) =>
    void run(async () => {
      setError('')
      try {
        await action()
        await onSaved()
        say(done, 'success')
        onClose()
      } catch (e) {
        setError(messageOf(e))
      }
    })
  const save = () => {
    const pricePaise = toPaise(price)
    if (pricePaise === undefined) return setError('Enter a price, such as 20 or 20.50. Enter 0 when it is free.')
    const checked = addonInputSchema.safeParse({ name, pricePaise })
    if (!checked.success) return setError(checked.error.issues[0]?.message ?? 'Check the name and the price.')
    send(() => api(addon ? `${base}/addons/${addon.id}` : `${base}/addons`, addonSchema, { body: checked.data, method: addon ? 'PUT' : 'POST' }), 'Sent for approval.')
  }

  return (
    <Sheet onClose={onClose} title={addon ? 'Change the add-on' : 'New add-on'}>
      <Text size="caption" tone="muted">An admin checks this before customers see it. To offer it with a dish, choose it in the form of that dish.</Text>
      <Input label="Name" maxLength={60} onChangeText={setName} placeholder="Extra cheese" value={name} />
      <Input keyboardType="decimal-pad" label="Price (₹)" maxLength={9} onChangeText={setPrice} placeholder="20" value={price} />
      {error !== '' && <Text tone="danger">{error}</Text>}
      <Button busy={busy} label={addon ? 'Send the change for approval' : 'Send for approval'} onPress={save} />
      {addon &&
        (isDeleting ? (
          <Button
            disabled={busy}
            icon={Trash2}
            label={`Yes, delete ${addon.name}`}
            onPress={() => send(() => api(`${base}/addons/${addon.id}`, z.unknown(), { method: 'DELETE' }), 'Deleted.')}
            tone="danger"
          />
        ) : (
          <Link danger disabled={busy} label="Delete this add-on" onPress={() => setDeleting(true)} />
        ))}
    </Sheet>
  )
}

/** A category only this restaurant uses: its name, a photo and whether customers see it. */
function CategorySheet({ category, base, onClose, onSaved }: { category: FoodCategoryDto | undefined; base: string; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const say = useSay()
  // A change that waits for an admin is what the owner wrote last, so that is what the form shows.
  const written = category?.pendingEdit ?? category
  const [name, setName] = useState(written?.name ?? '')
  const [image, setImage] = useState(written?.image ?? '')
  const [isActive, setActive] = useState(category?.isActive ?? true)
  const [error, setError] = useState('')
  const [busy, run] = useBusy()

  const save = () => {
    const checked = categoryInputSchema.safeParse({ image: image.trim(), isActive, name, sortOrder: category?.sortOrder ?? 0 })
    if (!checked.success) {
      return setError(checked.error.issues[0]?.path[0] === 'image' ? 'The photo must be a link that starts with https://.' : (checked.error.issues[0]?.message ?? 'Check the name.'))
    }
    void run(async () => {
      setError('')
      try {
        await api(category ? `${base}/categories/${category.id}` : `${base}/categories`, foodCategorySchema, { body: checked.data, method: category ? 'PUT' : 'POST' })
        await onSaved()
        say('Saved.', 'success')
        onClose()
      } catch (e) {
        setError(messageOf(e))
      }
    })
  }

  return (
    <Sheet onClose={onClose} title={category ? 'Change the category' : 'New category'}>
      <Input label="Name" maxLength={60} onChangeText={setName} placeholder="Starters" value={name} />
      <Input autoCapitalize="none" autoCorrect={false} keyboardType="url" label="Photo link, starts with https:// (optional)" maxLength={500} onChangeText={setImage} value={image} />
      <Row>
        <Fill>
          <Strong>Show to customers</Strong>
          <Text size="caption" tone="muted">Switch off to hide the category and its dishes.</Text>
        </Fill>
        <Toggle label="Show this category to customers" onChange={setActive} value={isActive} />
      </Row>
      <Text size="caption" tone="muted">An admin checks a new category, and a new name or photo. Customers see it after that.</Text>
      {error !== '' && <Text tone="danger">{error}</Text>}
      <Button busy={busy} label="Save the category" onPress={save} />
    </Sheet>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  group: { gap: 10 },
  card: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 20, borderWidth: 1, flexDirection: 'row', gap: 10, padding: 12, ...shadow },
  cardBody: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 12 },
  dim: { opacity: 0.45 },
  nameRow: { flexDirection: 'row', gap: 6 },
  mark: { paddingTop: 3 },
  name: { color: colors.text, fontSize: fs.body, fontWeight: '600' },
  sub: { color: colors.textSecondary, fontSize: fs.label, marginTop: 2 },
  priceRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 3 },
  price: { color: colors.text, fontSize: fs.card, fontWeight: '700' },
  was: { color: colors.textMuted, fontSize: fs.secondary, textDecorationLine: 'line-through' },
  stock: { alignItems: 'center', gap: 4, width: 76 },
  stockText: { color: colors.accent, fontSize: fs.meta, fontWeight: '700', textAlign: 'center' },
  stockOff: { color: colors.danger },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 20, borderWidth: 1, flexBasis: '46%', flexGrow: 1, ...shadow },
  tileBody: { gap: 4, padding: 12 },
  edit: { alignItems: 'center', backgroundColor: colors.soft, borderRadius: 16, height: 32, justifyContent: 'center', position: 'absolute', right: 10, top: 10, width: 32 },
  add: { alignItems: 'center', backgroundColor: colors.primary, borderRadius: 24, bottom: 16, flexDirection: 'row', gap: 6, height: 48, paddingHorizontal: 18, position: 'absolute', right: 16, ...shadow },
  addText: { color: colors.white, fontSize: fs.body, fontWeight: '700' },
  pressed: { opacity: 0.6 },
})
