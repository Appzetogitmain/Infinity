/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useCallback } from 'react'
import { Image, RefreshControl, ScrollView, View } from 'react-native'
import { homeSchema, shopCardSchema } from '@shared/contracts/laundry'
import type { ServiceId } from '@shared/contracts/laundry'
import { z } from 'zod'
import { api } from '../../api'
import { CartBar, Failed, Notice, Photo, Press, SkeletonList, TextLink, TopBar, Words, box, icons, text } from '../../kit/parts'
import { useLoad } from '../../kit/useLoad'
import { Button, Label, color, themed } from '../../ui'
import { planBars } from './model'
import { Head, OrderRow, ServiceTile, ShopRow, cartPaise, plain } from './parts'
import { useLaundry } from './store'

const basket = require('../../images/orbit-laundry.png') as number
const fetchHome = () => api('/laundry/home', homeSchema)
const shopsSchema = z.array(shopCardSchema)
const first: ServiceId[] = ['wash_fold', 'dry_cleaning', 'steam_ironing', 'shoe_cleaning', 'bag_cleaning', 'carpet_cleaning', 'sofa_cleaning', 'tailoring']

export function Home({ isInFront }: { isInFront: boolean }) {
  const { book, cart, onClose, open } = useLaundry()
  const home = useLoad(fetchHome, isInFront ? 20_000 : 0, 'laundry-home')
  const at = book?.address?.location
  const path = at && `/laundry/shops?latitude=${at.latitude}&longitude=${at.longitude}`
  const load = useCallback(async () => (path ? api(path, shopsSchema) : []), [path])
  const shops = useLoad(load, 0, path ?? '')
  const plan = home.data?.subscription
  const active = home.data?.active ?? []

  return (
    <View style={box.fill}>
      <TopBar address={book?.address} note="Choose where we collect it" onAddress={() => open({ name: 'addresses' })} onClose={onClose} onOrders={() => open({ name: 'orders' })} />
      <ScrollView
        contentContainerStyle={[box.content, styles.end]}
        refreshControl={<RefreshControl colors={[color.purple]} onRefresh={() => void Promise.all([home.reload(), shops.reload()])} refreshing={false} tintColor={color.purple} />}
      >
        <View style={styles.hero}>
          <View style={box.row}>
            <View style={styles.heroWords}>
              <Words style={styles.heroTitle}>Fresh clothes, no effort</Words>
              <Words>We collect, clean and bring it back. You approve the final price before we start.</Words>
            </View>
            <Image accessible={false} resizeMode="contain" source={basket} style={styles.basket} />
          </View>
          <Button label="Schedule a pickup" onPress={() => open({ name: 'quick' })} />
        </View>

        {active.slice(0, 3).map((order) => <OrderRow key={order.id} order={order} />)}
        {active.length > 3 && <TextLink label={`See all ${active.length} orders`} onPress={() => open({ name: 'orders' })} />}
        {home.error && !home.data && <Words style={text.error}>{home.error}</Words>}

        {plan && (
          <Press onPress={() => open({ id: plan.id, name: 'plan' })} style={box.card}>
            <View style={box.between}>
              <Words style={text.strong}>{plan.name}</Words>
              <Words style={text.small}>{plan.isPaused ? 'Paused' : `${plan.daysLeft} days left`}</Words>
            </View>
            <Words>{planBars(plan).map(({ all, name, unit, used }) => `${name} ${used}/${all}${unit ? ` ${unit}` : ''}`).join('  ·  ')}</Words>
          </Press>
        )}

        <Head right={<TextLink label="View all" onPress={() => open({ name: 'services' })} />} title="What do you need?" />
        <View style={plain.tiles}>{first.map((id) => <ServiceTile id={id} key={id} onPress={() => open({ name: 'shops', service: id, title: 'Shops near you' })} />)}</View>

        {home.data?.banners.map((banner) => (
          <View key={banner.image + banner.title} style={styles.banner}>
            <Photo icon={icons.store} style={styles.bannerPhoto} uri={banner.image} />
            {(banner.title !== '' || banner.text !== '') && <View style={styles.bannerWords}><Words style={text.strong}>{banner.title}</Words><Words>{banner.text}</Words></View>}
          </View>
        ))}
        {(home.data?.coupons.length ?? 0) > 0 && (
          <>
            <Head title="Offers" />
            {home.data?.coupons.map(({ code, text: offer }) => (
              <View key={code} style={[box.card, box.between]}><Words style={[text.strong, box.fill]}>{offer}</Words><Label style={styles.code}>{code}</Label></View>
            ))}
          </>
        )}

        <Head right={<TextLink label="See all" onPress={() => open({ name: 'shops', title: 'Shops near you' })} />} title="Shops near you" />
        {!at ? (
          <Notice action={{ label: 'Choose an address', onPress: () => open({ name: 'addresses' }) }} body="Then we show the shops that come to you." icon={icons.pin} title="Where should we collect it?" />
        ) : shops.isLoading ? <SkeletonList heights={[120, 120]} /> : shops.error && !shops.data ? <Failed error={shops.error} onRetry={() => void shops.reload()} /> : shops.data?.length ? (
          shops.data.slice(0, 5).map((shop) => <ShopRow key={shop.id} onPress={() => open({ id: shop.id, name: 'shop' })} shop={shop} />)
        ) : (
          <Notice action={{ label: 'Change the address', onPress: () => open({ name: 'addresses' }) }} body="No laundry shop comes to this address yet." icon={icons.store} title="Not here yet" />
        )}
        {(home.data?.recent.length ?? 0) > 0 && (
          <>
            <Head title="Order again" />
            {home.data?.recent.map((order) => <OrderRow key={order.id} order={order} />)}
          </>
        )}
        <View style={[box.card, box.between]}>
          <TextLink label="My measurements" onPress={() => open({ name: 'measurements' })} />
          <TextLink label="My reports" onPress={() => open({ name: 'claims' })} />
        </View>
      </ScrollView>
      {cart && isInFront && <CartBar count={cart.lines.length} name={cart.shopName} onPress={() => open({ name: 'cart' })} paise={cartPaise(cart)} />}
    </View>
  )
}
const styles = themed(() => ({
  end: { paddingBottom: 96 },
  hero: { backgroundColor: color.white, borderColor: color.line, borderRadius: 22, borderWidth: 1, gap: 14, padding: 16 },
  heroWords: { flex: 1, gap: 4 },
  heroTitle: { color: color.text, fontSize: 21, fontWeight: '800', lineHeight: 27 },
  basket: { height: 92, width: 92 },
  banner: { backgroundColor: color.white, borderRadius: 18, overflow: 'hidden' },
  bannerPhoto: { height: 130, width: '100%' },
  bannerWords: { padding: 12 },
  code: { borderColor: color.purple, borderRadius: 8, borderStyle: 'dashed', borderWidth: 1, color: color.purple, fontSize: 13, fontWeight: '800', paddingHorizontal: 10, paddingVertical: 5 },
}))
