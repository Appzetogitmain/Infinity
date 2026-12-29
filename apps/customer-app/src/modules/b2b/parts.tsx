/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useCallback, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { gstStates, stateName, unitPriceOf } from '@shared/contracts/b2b'
import type { B2bBill, B2bOrderState, B2bProduct, B2bSupplierCard } from '@shared/contracts/b2b'
import { ApiRequestError } from '@shared/contracts/http'
import { rupees } from '../../kit/format'
import { makeLook } from '../../kit/look'
import { Press, icons as kitIcons } from '../../kit/parts'
import { messageOf } from '../../kit/useLoad'
import { Icon, Label } from '../../ui'

export { Page, Press, SkeletonList } from '../../kit/parts'
export { Icon, Label } from '../../ui'

export const icons = {
  ...kitIcons,
  document: require('../../images/document.png'),
  grid: require('../../images/services.png'),
  home: require('../../images/home.png'),
  shield: require('../../images/shield.png'),
} as const satisfies Record<string, number>

/** The teal of the B2B card on the home page, and the greys that go with it. Only this module uses them. */
export const color = {
  brand: '#018273',
  deep: '#01534A',
  tint: '#E2F5F1',
  page: '#F5F7F8',
  white: '#FFFFFF',
  text: '#12232B',
  sub: '#56666F',
  muted: '#93A1A8',
  line: '#DDE4E7',
  field: '#EEF2F3',
  error: '#D02B2B',
  success: '#0B7A3B',
  star: '#F5A524',
  amber: '#9A5B00',
  amberTint: '#FFF3DC',
} as const

export const look = makeLook({
  accent: color.brand,
  chip: color.field,
  danger: color.error,
  dangerTint: '#FEF0F0',
  dark: color.deep,
  done: [color.success, '#E3F6EA'],
  emptyIcon: icons.bag,
  line: color.line,
  lineLight: color.field,
  muted: color.muted,
  page: color.page,
  ring: '#B3E3DB',
  sub: color.sub,
  success: color.success,
  text: color.text,
  tint: color.tint,
  white: color.white,
})
export const { Arrow, Banners, Btn, CancelSheet, Chip, Failed, Field, Footer, Header, IconButton, Loading, Notice, Option, Photo, SearchBox, SectionHead, Sheet, StatusPill, TabBar, TextLink, Tile, Timeline, Words, box, text } = look

/** The reason of a wrong field says more than "correct the fields". */
export const reasonOf = (error: unknown) =>
  (error instanceof ApiRequestError ? Object.values(error.fieldErrors ?? {})[0] : undefined) ?? messageOf(error)

/** Runs something the buyer asked for and keeps the reason when it fails. Answers whether it worked. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = useCallback(async (action: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await action()
      return true
    } catch (e) {
      setError(reasonOf(e))
      return false
    } finally {
      setBusy(false)
    }
  }, [])
  return { busy, error, run, setError }
}

export const count = (value: number) => value.toLocaleString('en-IN')
export const showDay = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

export const Stars = ({ rating, ratingCount }: { rating: number; ratingCount: number }) => (
  <View style={styles.stars}>
    <Icon size={13} source={icons.star} tint={ratingCount ? color.star : color.muted} />
    <Label style={text.small}>{ratingCount ? `${rating} (${ratingCount})` : 'New'}</Label>
  </View>
)

/** A product in a grid or a row: the photo, the price from the minimum quantity, and who sells it. */
export function ProductCard({ product, onPress, isRow = false }: { product: B2bProduct; onPress: () => void; isRow?: boolean }) {
  const lowest = product.tiers.at(-1)?.pricePaise
  const isOut = product.stock < product.moq
  return (
    <Press accessibilityLabel={`${product.name}, ${rupees(product.pricePaise)} per ${product.unit}`} onPress={onPress} style={[styles.product, isRow && styles.productRow]}>
      <View>
        <Photo style={styles.photo} uri={product.images[0] ?? ''} />
        {lowest !== undefined && !isOut && <Label style={styles.badge}>Bulk price</Label>}
        {isOut && <Label style={[styles.badge, styles.out]}>Out of stock</Label>}
      </View>
      <View style={styles.productBody}>
        <Label adjustsFontSizeToFit={false} numberOfLines={2} style={styles.name}>{product.name}</Label>
        <Label style={styles.price}>
          {rupees(product.pricePaise)}
          <Label style={text.small}>{` / ${product.unit}`}</Label>
        </Label>
        {lowest !== undefined && <Label style={styles.low}>{`${rupees(lowest)} in bulk`}</Label>}
        <Label style={styles.moq}>{`Min. order ${count(product.moq)} ${product.unit}`}</Label>
        <View style={styles.seller}>
          <Icon size={12} source={icons.shield} tint={color.brand} />
          <Label adjustsFontSizeToFit={false} style={[text.small, box.fill]}>{product.supplier.name}</Label>
        </View>
      </View>
    </Press>
  )
}

export const ProductGrid = ({ products, onOpen }: { products: B2bProduct[]; onOpen: (id: string) => void }) => (
  <View style={styles.grid}>
    {products.map((product) => (
      <ProductCard key={product.id} onPress={() => onOpen(product.id)} product={product} />
    ))}
  </View>
)

export function SupplierRow({ supplier, onPress, isOn }: { supplier: B2bSupplierCard; onPress: () => void; isOn?: boolean }) {
  return (
    <Press accessibilityState={isOn === undefined ? {} : { selected: isOn }} onPress={onPress} style={[box.card, box.row, isOn && styles.chosen]}>
      <Photo icon={icons.store} style={styles.logo} uri={supplier.logo} />
      <View style={box.fill}>
        <Label adjustsFontSizeToFit={false} style={text.strong}>{supplier.name}</Label>
        <Label style={text.small}>{[supplier.city, supplier.state].filter(Boolean).join(', ')}</Label>
        <View style={box.row}>
          <Stars rating={supplier.rating} ratingCount={supplier.ratingCount} />
          <Label style={text.small}>{`${count(supplier.productCount)} products`}</Label>
        </View>
      </View>
      {isOn && <Icon size={20} source={icons.check} tint={color.brand} />}
    </Press>
  )
}

/** The price slabs, with the one of this quantity marked. */
export function Slabs({ product, quantity }: { product: Pick<B2bProduct, 'pricePaise' | 'tiers' | 'moq' | 'unit'>; quantity: number }) {
  const now = unitPriceOf(product, quantity)
  return (
    <View style={styles.slabs}>
      {[{ minQuantity: product.moq, pricePaise: product.pricePaise }, ...product.tiers].map((tier) => (
        <View key={tier.minQuantity} style={[styles.slab, tier.pricePaise === now && styles.slabOn]}>
          <Label style={text.small}>{`From ${count(tier.minQuantity)}`}</Label>
          <Label style={text.strong}>{rupees(tier.pricePaise)}</Label>
        </View>
      ))}
    </View>
  )
}

const Line = ({ label, value, isTotal = false }: { label: string; value: string; isTotal?: boolean }) => (
  <View style={box.between}>
    <Words style={isTotal ? text.strong : undefined}>{label}</Words>
    <Label style={isTotal ? text.strong : styles.amount}>{value}</Label>
  </View>
)
export { Line }

export function Bill({ bill, tax }: { bill: Omit<B2bBill, 'lines'>; tax?: 'halves' | 'igst' }) {
  const half = Math.floor(bill.gstPaise / 2)
  return (
    <>
      <Line label="Goods" value={rupees(bill.goodsPaise)} />
      <Line label="Freight" value={bill.freightPaise ? rupees(bill.freightPaise) : 'Included'} />
      {tax === 'halves' ? (
        <>
          <Line label="CGST" value={rupees(half)} />
          <Line label="SGST" value={rupees(bill.gstPaise - half)} />
        </>
      ) : (
        <Line label={tax ? 'IGST' : 'GST'} value={rupees(bill.gstPaise)} />
      )}
      <Line isTotal label="Total" value={rupees(bill.totalPaise)} />
    </>
  )
}

export const toneOf = (status: B2bOrderState) => (status === 'delivered' ? 'done' : status === 'cancelled' || status === 'rejected' ? 'off' : 'live')

/** A field that opens a list, for choices that are too many for chips. */
export function Pick({ label, value, options, onPick, error }: { label: string; value: string; options: readonly (readonly [string, string])[]; onPick: (key: string) => void; error?: string }) {
  const [isOpen, setOpen] = useState(false)
  return (
    <View>
      <Label style={styles.pickLabel}>{label}</Label>
      <Press accessibilityLabel={label} onPress={() => setOpen(true)} style={[styles.pick, error ? styles.wrong : undefined]}>
        <Label style={[styles.pickText, !value && styles.pickEmpty]}>{options.find(([key]) => key === value)?.[1] ?? 'Choose'}</Label>
        <Icon size={16} source={icons.chevron} tint={color.sub} />
      </Press>
      {error ? <Words style={text.error}>{error}</Words> : null}
      {isOpen && (
        <Sheet onClose={() => setOpen(false)} title={label}>
          {options.map(([key, name]) => (
            <Option key={key} label={name} on={key === value} onPress={() => { onPick(key); setOpen(false) }} role="radio" />
          ))}
        </Sheet>
      )}
    </View>
  )
}

export type AddressForm = { line: string; city: string; stateCode: string; pincode: string }
export const emptyAddress: AddressForm = { city: '', line: '', pincode: '', stateCode: '' }
export const showAddress = ({ line, city, stateCode, pincode }: AddressForm) => `${line}, ${city}, ${stateName(stateCode)} ${pincode}`

export function AddressFields({ value, onChange, errors }: { value: AddressForm; onChange: (value: AddressForm) => void; errors: Record<string, string> }) {
  return (
    <>
      <Field error={errors['address.line']} label="Building, street and area" maxLength={200} onChangeText={(line) => onChange({ ...value, line })} value={value.line} />
      <Field error={errors['address.city']} label="City" maxLength={80} onChangeText={(city) => onChange({ ...value, city })} value={value.city} />
      <Pick error={errors['address.stateCode']} label="State" onPick={(stateCode) => onChange({ ...value, stateCode })} options={gstStates} value={value.stateCode} />
      <Field error={errors['address.pincode']} keyboardType="number-pad" label="Pincode" maxLength={6} onChangeText={(pincode) => onChange({ ...value, pincode })} value={value.pincode} />
    </>
  )
}

/** The first problem of each field, by its path such as "address.city". */
export function problemsOf(issues: readonly { path: PropertyKey[]; message: string }[]) {
  const problems: Record<string, string> = {}
  for (const { path, message } of issues) problems[path.join('.')] ??= message
  return problems
}

export const Rail = ({ children }: { children: React.ReactNode }) => (
  <ScrollView contentContainerStyle={box.rail} horizontal showsHorizontalScrollIndicator={false} style={box.bleed}>{children}</ScrollView>
)

const styles = StyleSheet.create({
  stars: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  product: { backgroundColor: color.white, borderColor: color.line, borderRadius: 16, borderWidth: 1, flexBasis: '46%', flexGrow: 1, maxWidth: '49%', overflow: 'hidden' },
  productRow: { flexBasis: 'auto', flexGrow: 0, maxWidth: 170, width: 170 },
  photo: { backgroundColor: color.field, height: 140, width: '100%' },
  badge: { backgroundColor: color.brand, borderRadius: 6, color: color.white, fontSize: 10, fontWeight: '700', left: 8, overflow: 'hidden', paddingHorizontal: 7, paddingVertical: 3, position: 'absolute', top: 8 },
  out: { backgroundColor: color.sub },
  productBody: { gap: 3, padding: 10 },
  name: { color: color.text, fontSize: 13.5, fontWeight: '600', lineHeight: 18, minHeight: 36 },
  price: { color: color.text, fontSize: 16, fontWeight: '800' },
  low: { color: color.success, fontSize: 12, fontWeight: '700' },
  moq: { color: color.amber, fontSize: 11.5, fontWeight: '600' },
  seller: { alignItems: 'center', flexDirection: 'row', gap: 4, marginTop: 3 },
  chosen: { borderColor: color.brand, borderWidth: 1.5 },
  logo: { borderRadius: 14, height: 54, width: 54 },
  slabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  slab: { backgroundColor: color.field, borderColor: color.field, borderRadius: 12, borderWidth: 1.5, gap: 2, minWidth: 92, padding: 10 },
  slabOn: { backgroundColor: color.tint, borderColor: color.brand },
  amount: { color: color.text, fontSize: 13.5, fontWeight: '600' },
  pickLabel: { color: color.sub, fontSize: 12.5, fontWeight: '600', marginBottom: 5 },
  pick: { alignItems: 'center', backgroundColor: color.white, borderColor: color.line, borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 8, minHeight: 48, paddingHorizontal: 14 },
  pickText: { color: color.text, flex: 1, fontSize: 15 },
  pickEmpty: { color: color.muted },
  wrong: { borderColor: color.error },
})
