import { useState } from 'react'
import type { ReactNode } from 'react'
import { Image, Pressable, StyleSheet, View } from 'react-native'
import type { OrderCard, ServiceId, ShopCard } from '@shared/contracts/laundry'
import { linePrice, services, stateNames, unitNames } from '@shared/contracts/laundry'
import { photoUrl } from '../../api'
import { rupees } from '../../kit/format'
import { Photo, Press, TextLink, Words, box, icons, text } from '../../kit/parts'
import { Icon, Label, color, themed } from '../../ui'
import { dayOf, windowText } from './model'
import type { Cart } from './model'
import { canPickPhoto, pickPhoto } from './photo'
import { useAction, useLaundry } from './store'

export const emoji: Record<ServiceId, string> = {
  alterations: '✂️', bag_cleaning: '👜', carpet_cleaning: '🧶', concierge: '🛎️', curtain_cleaning: '🪟', dry_cleaning: '🧥', home_organisation: '🗄️', pickup_delivery: '🛵', premium_care: '✨', shoe_cleaning: '👟', sofa_cleaning: '🛋️',
  steam_ironing: '👔', subscription: '📅', tailoring: '🧵', wash_fold: '🧺', wedding_dress: '👗',
}
export const serviceName = (id: ServiceId) => services[id].name
/** Before fees, wishes and coupons. The server makes the real bill in the cart. */
export const cartPaise = ({ lines }: Pick<Cart, 'lines'>) => lines.reduce((sum, { quantity, rate }) => sum + linePrice(rate, quantity), 0)

export function Head({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={box.between}>
      <Label accessibilityRole="header" style={text.title}>{title}</Label>
      {right}
    </View>
  )
}

export function ServiceTile({ id, onPress }: { id: ServiceId; onPress: () => void }) {
  return (
    <Press accessibilityLabel={serviceName(id)} onPress={onPress} style={styles.tile}>
      <View style={styles.emojiBox}><Words style={styles.emoji}>{emoji[id]}</Words></View>
      <Words style={styles.tileName}>{serviceName(id)}</Words>
    </Press>
  )
}

/** "₹79 / kg", or what is said when the price comes after looking at it. */
export const priceText = ({ pricePaise, unit }: NonNullable<ShopCard['from']>) => (unit === 'quote' ? 'Price after inspection' : `${rupees(pricePaise)} / ${unitNames[unit]}`)

export function ShopRow({ shop, onPress }: { shop: ShopCard; onPress: () => void }) {
  const tags = [shop.hasExpress && 'Express', shop.hasPlans && 'Plans', shop.isEco && 'Eco-friendly', shop.freeFromPaise > 0 && `Free pickup from ${rupees(shop.freeFromPaise)}`].filter(Boolean) as string[]
  const [today] = useState(() => dayOf(Date.now()))
  return (
    <Press accessibilityLabel={`${shop.name}, ${shop.distanceKm} km`} onPress={onPress} style={[box.card, styles.shop]}>
      <Photo icon={icons.store} style={styles.photo} uri={shop.photo} />
      <View style={[box.fill, styles.shopWords]}>
        <View style={box.between}>
          <Words style={[text.strong, styles.shopName]}>{shop.name}</Words>
          <View style={styles.rating}>
            <Icon size={12} source={icons.star} tint={color.white} />
            <Label style={styles.ratingText}>{shop.ratingCount ? shop.rating.toFixed(1) : 'New'}</Label>
          </View>
        </View>
        <Words style={text.small}>{[shop.area || shop.city, `${shop.distanceKm} km`, shop.isOpen ? 'Open now' : 'Closed now'].join(' · ')}</Words>
        {shop.from && <Words style={styles.from}>{shop.from.unit === 'quote' ? priceText(shop.from) : `From ${priceText(shop.from)}`}</Words>}
        <Words style={text.small}>{[shop.nextPickup && `Next: ${windowText(new Date(Date.parse(`${shop.nextPickup.day}T00:00:00+05:30`) + shop.nextPickup.hour * 3_600_000).toISOString(), today)}`, `ready in ${shop.hours} h`].filter(Boolean).join(' · ')}</Words>
        {tags.length > 0 && <View style={styles.tags}>{tags.map((tag) => <Tag key={tag} label={tag} />)}</View>}
      </View>
    </Press>
  )
}

const tones = { good: ['#E5F7EE', '#0B7A4B'], plain: ['#EEF0F6', '#3B4560'], warn: ['#FFF3D6', '#8A5A00'] } as const
export const Tag = ({ label, tone = 'plain' }: { label: string; tone?: keyof typeof tones }) => (
  <View style={[styles.tag, { backgroundColor: tones[tone][0] }]}><Label style={[styles.tagText, { color: tones[tone][1] }]}>{label}</Label></View>
)
const toneOf = ({ status, isLate }: Pick<OrderCard, 'status' | 'isLate'>) => (status === 'awaiting_approval' || isLate ? 'warn' : status === 'completed' || status === 'delivered' || status === 'ready' ? 'good' : 'plain')

export function OrderRow({ order }: { order: OrderCard }) {
  const { open } = useLaundry()
  const [today] = useState(() => dayOf(Date.now()))
  const isBefore = order.status === 'pending' || order.status === 'accepted'
  return (
    <Press accessibilityLabel={`Order ${order.number}, ${stateNames[order.status]}`} onPress={() => open({ id: order.id, name: 'order' })} style={box.card}>
      <View style={box.between}>
        <Words style={[text.strong, box.fill]}>{order.shop.name}</Words>
        <Tag label={order.isLate ? 'Late' : stateNames[order.status]} tone={toneOf(order)} />
      </View>
      <Words>{order.title}</Words>
      <View style={box.between}>
        <Words style={[text.small, box.fill]}>{`#${order.number} · ${isBefore ? (order.kind === 'visit' ? 'Visit' : 'Pickup') : 'Ready'} ${windowText(isBefore ? order.startAt : order.dueAt, today)}`}</Words>
        <Label style={text.strong}>{rupees(order.totalPaise)}</Label>
      </View>
      {order.duePaise > 0 && order.status === 'confirmed' && <Words style={styles.due}>{`${rupees(order.duePaise)} to pay`}</Words>}
    </Press>
  )
}

/** Photos that go with an order or a report. Each is sent at once, and the answer is its path. */
export function Photos({ photos, onChange, label }: { photos: string[]; onChange: (photos: string[]) => void; label: string }) {
  const { user } = useLaundry()
  const { busy, error, run } = useAction()
  const add = (camera: boolean) =>
    void run(async () => {
      const path = await pickPhoto(camera, user)
      if (path) onChange([...photos, path])
    })
  if (!canPickPhoto && !photos.length) return null
  return (
    <View style={styles.photos}>
      <Label style={text.strong}>{label}</Label>
      <View style={styles.tags}>
        {photos.map((path) => (
          <Pressable accessibilityLabel="Remove this photo" accessibilityRole="button" key={path} onPress={() => onChange(photos.filter((one) => one !== path))}>
            <Image source={{ uri: photoUrl(path) }} style={styles.small} />
          </Pressable>
        ))}
      </View>
      {photos.length < 6 && canPickPhoto && (
        <View style={box.row}>
          <TextLink label={busy ? 'Sending...' : 'Take a photo'} onPress={() => !busy && add(true)} />
          <TextLink label="From the gallery" onPress={() => !busy && add(false)} />
        </View>
      )}
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </View>
  )
}

export const styles = themed(() => ({
  tile: { alignItems: 'center', gap: 6, paddingVertical: 4, width: '25%' },
  emojiBox: { alignItems: 'center', backgroundColor: color.white, borderColor: color.line, borderRadius: 20, borderWidth: 1, height: 60, justifyContent: 'center', width: 60 },
  emoji: { fontSize: 27, lineHeight: 36 },
  tileName: { color: color.text, fontSize: 11.5, fontWeight: '600', lineHeight: 15, paddingHorizontal: 3, textAlign: 'center' },
  shop: { alignItems: 'flex-start', flexDirection: 'row', gap: 12 },
  shopWords: { gap: 3 },
  shopName: { flex: 1 },
  photo: { borderRadius: 14, height: 88, width: 80 },
  rating: { alignItems: 'center', backgroundColor: color.success, borderRadius: 8, flexDirection: 'row', gap: 3, paddingHorizontal: 7, paddingVertical: 3 },
  ratingText: { color: color.white, fontSize: 12, fontWeight: '700' },
  from: { color: color.purple, fontWeight: '700' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  tagText: { fontSize: 11, fontWeight: '700' },
  due: { color: color.error, fontWeight: '700' },
  photos: { gap: 8 },
  small: { borderRadius: 12, height: 64, width: 64 },
}))
export const plain = StyleSheet.create({ tiles: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 } })
