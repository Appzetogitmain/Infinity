import { useState } from 'react'
import type { ReactNode } from 'react'
import { Image, Pressable, View } from 'react-native'
import type { OrderCard, ServiceId, ShopCard } from '@shared/contracts/laundry'
import { linePrice, services, stateNames, unitNames } from '@shared/contracts/laundry'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import { rupees } from '../../kit/format'
import { box, color, Icon, icons, Label, letters, Photo, pictures, Press, text, TextLink, themed, v, Verified, Words } from './look'
import { dayOf, whenText } from './model'
import type { Cart } from './model'
import { canPickPhoto, pickPhoto } from './photo'
import { useAction, useLaundry } from './store'

/** Short enough for a tile. */
const shortNames: Partial<Record<ServiceId, string>> = {
  alterations: 'Alterations', bag_cleaning: 'Bag Care', carpet_cleaning: 'Carpets', concierge: 'Concierge', curtain_cleaning: 'Curtains', home_organisation: 'Organising', premium_care: 'Premium Care', shoe_cleaning: 'Shoe Care', sofa_cleaning: 'Sofas', steam_ironing: 'Ironing',
  subscription: 'Monthly Plans', wash_fold: 'Wash & Fold', wedding_dress: 'Wedding Wear',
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

/** Services as pictures, side by side. As wide as the page allows, so they fit every phone. */
export function ServiceTiles({ ids, across, onPick }: { ids: readonly ServiceId[]; across: number; onPick?: (id: ServiceId) => void }) {
  const { open } = useLaundry()
  const go = (id: ServiceId) => (onPick ? onPick(id) : open({ name: 'shops', ...(id === 'subscription' ? { only: 'plans' } : { service: id }), title: serviceName(id) }))
  return (
    <View style={styles.tiles}>
      {ids.map((id) => (
        <View key={id} style={[styles.tile, { width: `${100 / across}%` }]}>
          <Press accessibilityLabel={serviceName(id)} onPress={() => go(id)}>
            <Image accessible={false} resizeMode="cover" source={pictures[id]} style={styles.tilePhoto} />
            <Label adjustsFontSizeToFit={false} numberOfLines={2} style={styles.tileName}>{shortNames[id] ?? serviceName(id)}</Label>
          </Press>
        </View>
      ))}
    </View>
  )
}

/** "₹79 / kg", or what is said when the price comes after looking at it. */
export const priceText = ({ pricePaise, unit }: NonNullable<ShopCard['from']>) => (unit === 'quote' ? 'Price after inspection' : `${rupees(pricePaise)} / ${unitNames[unit]}`)

/** A shop with its photo, what it costs and how fast it is. The heart keeps it under Saved shops. */
export function ShopRow({ shop, onPress, hasTags = false }: { shop: ShopCard; onPress: () => void; hasTags?: boolean }) {
  const [isSaved, setSaved] = useState(shop.isFavourite)
  const tags = hasTags ? ([!shop.isOpen && 'Closed now', shop.hasExpress && 'Express', shop.hasPlans && 'Plans', shop.isEco && 'Eco-friendly', shop.freeFromPaise > 0 && `Free pickup from ${rupees(shop.freeFromPaise)}`].filter(Boolean) as string[]) : []
  const save = () => {
    setSaved(!isSaved)
    void api(`/laundry/shops/${shop.id}/favourite`, z.null(), { body: { isOn: !isSaved }, method: 'PUT' }).catch(() => setSaved(isSaved))
  }
  return (
    <View style={styles.shop}>
      <Press accessibilityLabel={`${shop.name}, ${shop.distanceKm} km`} onPress={onPress} style={styles.shopIn}>
        <Photo style={styles.photo} uri={shop.photo} />
        <View style={styles.shopWords}>
          <View style={styles.shopTop}>
            <Label adjustsFontSizeToFit={false} numberOfLines={2} style={styles.shopName}>{shop.name}</Label>
            <View style={styles.rating}><Icon size={14} source={icons.star} tint={v.success} /><Label style={styles.ratingText}>{shop.ratingCount ? shop.rating.toFixed(1) : 'New'}</Label></View>
          </View>
          <View style={styles.facts}><Verified size={14} /><Words style={[text.small, styles.shrink]}>{`${shop.distanceKm} km  •  ${shop.hours} hrs${shop.isOpen || hasTags ? '' : '  •  Closed'}`}</Words></View>
          {shop.from && <View style={styles.from}><Label style={styles.fromText}>{shop.from.unit === 'quote' ? 'Price on inspection' : `From ${rupees(shop.from.pricePaise)}/${unitNames[shop.from.unit]}`}</Label></View>}
          {tags.length > 0 && <View style={styles.tags}>{tags.map((tag) => <Tag key={tag} label={tag} />)}</View>}
        </View>
      </Press>
      <Press accessibilityLabel={isSaved ? `Remove ${shop.name} from saved` : `Save ${shop.name}`} bounce hitSlop={8} onPress={save} style={styles.heart}><Icon size={22} source={isSaved ? icons.heartFull : icons.heart} tint={isSaved ? v.danger : v.sub} /></Press>
    </View>
  )
}

const tones = { good: ['#E5F7EE', '#0B7A4B'], plain: [v.tint, v.dark], warn: ['#FFF3D6', '#8A5A00'] } as const
export const Tag = ({ label, tone = 'plain' }: { label: string; tone?: keyof typeof tones }) => (
  <View style={[styles.tag, { backgroundColor: tones[tone][0] }]}><Label style={[styles.tagText, { color: tones[tone][1] }]}>{label}</Label></View>
)
const toneOf = ({ status, isLate }: Pick<OrderCard, 'status' | 'isLate'>) => (status === 'awaiting_approval' || isLate ? 'warn' : status === 'completed' || status === 'delivered' || status === 'ready' ? 'good' : 'plain')

export function OrderRow({ order }: { order: OrderCard }) {
  const { open } = useLaundry()
  const [today] = useState(() => dayOf(Date.now()))
  return (
    <Press accessibilityLabel={`Order ${order.number}, ${stateNames[order.status]}`} onPress={() => open({ id: order.id, name: 'order' })} style={box.card}>
      <View style={box.between}>
        <Words style={[text.strong, box.fill]}>{order.shop.name}</Words>
        <Tag label={order.isLate ? 'Late' : stateNames[order.status]} tone={toneOf(order)} />
      </View>
      <Words>{order.title}</Words>
      <View style={box.between}>
        <Words style={[text.small, box.fill]}>{`#${order.number} · ${whenText(order, today)}`}</Words>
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
  tiles: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4, marginTop: 10, rowGap: 12 },
  tile: { paddingHorizontal: 4 },
  tilePhoto: { aspectRatio: 400 / 360, borderRadius: 16, height: undefined, width: '100%' },
  tileName: { ...letters.tile, color: v.text, marginTop: 6, textAlign: 'center' },
  // As high as the one beside it on a wide screen.
  shop: { backgroundColor: v.white, borderColor: v.line, borderRadius: 18, borderWidth: 1, flexGrow: 1 },
  shopIn: { flexDirection: 'row', gap: 11, padding: 9 },
  photo: { alignSelf: 'stretch', borderRadius: 13, maxWidth: 190, minHeight: 92, overflow: 'hidden', width: '37%' },
  shopWords: { flex: 1, gap: 5, paddingVertical: 2 },
  shopTop: { alignItems: 'flex-start', flexDirection: 'row', gap: 6 },
  shopName: { ...letters.cardName, color: v.text, flex: 1 },
  facts: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  shrink: { flexShrink: 1 },
  rating: { alignItems: 'center', flexDirection: 'row', gap: 3 },
  ratingText: { ...letters.link, color: v.text },
  from: { alignSelf: 'flex-start', backgroundColor: v.tint, borderRadius: 9, marginRight: 34, paddingHorizontal: 9, paddingVertical: 5 },
  fromText: { ...letters.link, color: v.dark },
  heart: { bottom: 10, position: 'absolute', right: 11 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  tagText: { fontSize: 11, fontWeight: '700' },
  due: { color: color.error, fontWeight: '700' },
  photos: { gap: 8 },
  middle: { alignItems: 'center' },
  small: { borderRadius: 12, height: 64, width: 64 },
}))
