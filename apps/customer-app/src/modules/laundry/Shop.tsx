import { useCallback, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { preferenceNames, quantityText, shopPageSchema, unitNames } from '@shared/contracts/laundry'
import type { RateDto, ServiceId, ShopPage as Shop } from '@shared/contracts/laundry'
import { z } from 'zod'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { CartBar, Chip, Chips, Failed, Field, Header, IconButton, Photo, Press, Sheet, SkeletonList, TextLink, Words, box, icons, text } from '../../kit/parts'
import { useLoad } from '../../kit/useLoad'
import { Button, Label, color, themed } from '../../ui'
import { areaOf, clockText, dayOf, dayText, kindFor, placesOf, quantityOf } from './model'
import type { Cart } from './model'
import { Head, Tag, cartPaise, emoji, serviceName } from './parts'
import { BuySheet } from './Plans'
import { useAction, useLaundry } from './store'

const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function ShopPage({ id, service }: { id: string; service?: ServiceId | undefined }) {
  const { back, book } = useLaundry()
  const at = book?.address?.location
  const path = `/laundry/shops/${id}${at ? `?latitude=${at.latitude}&longitude=${at.longitude}` : ''}`
  const load = useCallback(() => api(path, shopPageSchema), [path])
  const { data, error, reload } = useLoad(load, 0, path)
  if (!data) return <View style={box.fill}><Header onBack={back} title="Shop" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <SkeletonList heights={[180, 90, 90, 90]} />}</View>
  return <Loaded onChanged={reload} shop={data} start={service} />
}

function Loaded({ shop, start, onChanged }: { shop: Shop; start: ServiceId | undefined; onChanged: () => Promise<void> }) {
  const { back, carts, open, pickCart, setLine, step } = useLaundry()
  const { error, run } = useAction()
  const sold = shop.offers.filter(({ service }) => shop.rates.some((rate) => rate.service === service))
  const [service, setService] = useState<ServiceId | undefined>(sold.find((one) => one.service === start)?.service ?? sold[0]?.service)
  const [isAtHome, setAtHome] = useState<boolean>()
  const [area, setArea] = useState<RateDto>()
  const [planId, setPlanId] = useState<string>()
  const [today] = useState(() => dayOf(Date.now()))
  const places = service ? placesOf(shop.offers, service) : []
  const kind: Cart['kind'] = places.length > 1 && isAtHome !== undefined ? (isAtHome ? 'visit' : 'collect') : kindFor(places)
  const cart = carts.find(({ shopId }) => shopId === shop.id)
  const lines = cart?.kind === kind ? cart.lines : []
  const plan = shop.plans.find((one) => one.id === planId)

  return (
    <View style={box.fill}>
      <Header onBack={back} right={<IconButton icon={shop.isFavourite ? icons.heartFull : icons.heart} label={shop.isFavourite ? 'Remove from saved' : 'Save this shop'} onPress={() => void run(async () => {
        await api(`/laundry/shops/${shop.id}/favourite`, z.null(), { body: { isOn: !shop.isFavourite }, method: 'PUT' })
        await onChanged()
      })} tint={color.red} />} title={shop.name} />
      <ScrollView contentContainerStyle={[box.content, styles.end]}>
        {shop.photos.length > 1 ? <ScrollView horizontal showsHorizontalScrollIndicator={false}>{shop.photos.map((uri) => <Photo icon={icons.store} key={uri} style={styles.photo} uri={uri} />)}</ScrollView> : <Photo icon={icons.store} style={styles.only} uri={shop.photos[0] ?? ''} />}
        <View style={box.card}>
          <View style={box.between}><Words style={text.title}>{shop.name}</Words><Tag label="Verified" tone="good" /></View>
          <Words>{shop.address}</Words>
          <Words style={text.small}>{[shop.ratingCount ? `★ ${shop.rating.toFixed(1)} (${shop.ratingCount})` : 'New shop', `${shop.distanceKm} km`, `${clockText(shop.openTime)} – ${clockText(shop.closeTime)}`, shop.daysOff.length ? `closed ${shop.daysOff.map((day) => days[day]).join(', ')}` : ''].filter(Boolean).join(' · ')}</Words>
          {shop.about !== '' && <Words>{shop.about}</Words>}
          <View style={styles.tags}>
            <Tag label={shop.pickupPaise ? `Pickup ${rupees(shop.pickupPaise)}` : 'Free pickup'} /><Tag label={shop.returnPaise ? `Return ${rupees(shop.returnPaise)}` : 'Free return'} />
            {shop.freeFromPaise > 0 && <Tag label={`Both free from ${rupees(shop.freeFromPaise)}`} tone="good" />}
            {shop.minimumPaise > 0 && <Tag label={`Smallest order ${rupees(shop.minimumPaise)}`} />}
            {shop.hasExpress && <Tag label={`Express in ${shop.expressHours} h`} tone="good" />}
            {shop.takesSelfDrop && <Tag label="Counter open" />}
          </View>
          {error !== '' && <Words style={text.error}>{error}</Words>}
        </View>

        <Chips>{sold.map((one) => <Chip key={one.service} label={`${emoji[one.service]} ${serviceName(one.service)}`} on={service === one.service} onPress={() => { setService(one.service); setAtHome(undefined) }} />)}</Chips>
        {places.length > 1 && (
          <View style={box.row}><Chip label="At my home" on={kind === 'visit'} onPress={() => setAtHome(true)} /><Chip label="In the shop" on={kind === 'collect'} onPress={() => setAtHome(false)} /></View>
        )}
        {cart && cart.kind !== kind && <Words style={text.small}>{cart.kind === 'visit' ? 'You have a visit in your cart. Adding this starts a new cart for things we collect.' : 'You have things to collect in your cart. Adding this starts a new cart for a visit.'}</Words>}
        {shop.rates.filter((rate) => rate.service === service).map((rate) => {
          const quantity = quantityOf(lines, rate.id)
          return (
            <View key={rate.id} style={[box.card, box.row]}>
              <View style={box.fill}>
                <Words style={text.strong}>{rate.name}</Words>
                <Words>{rate.unit === 'quote' ? 'You get a price after we have seen it' : `${rupees(rate.pricePaise)} per ${unitNames[rate.unit]}`}</Words>
                {rate.minimum > 0 && <Words style={text.small}>{`At least ${quantityText(rate.minimum, rate.unit)} is charged`}</Words>}
                {rate.unit === 'sqft' && <TextLink label="Enter width and length" onPress={() => setArea(rate)} />}
              </View>
              {quantity ? (
                <View style={styles.stepper}>
                  <IconButton icon={icons.minus} label={`Less ${rate.name}`} onPress={() => step(shop, kind, rate, -1)} />
                  <Label accessibilityLiveRegion="polite" style={styles.quantity}>{quantityText(quantity, rate.unit)}</Label>
                  <IconButton icon={icons.plus} label={`More ${rate.name}`} onPress={() => step(shop, kind, rate, 1)} />
                </View>
              ) : <Press accessibilityLabel={`Add ${rate.name}`} hitSlop={6} onPress={() => step(shop, kind, rate, 1)} style={styles.add}><Label style={styles.addText}>Add</Label></Press>}
            </View>
          )
        })}

        {shop.plans.length > 0 && <Head title="Monthly plans" />}
        {shop.plans.map((one) => (
          <View key={one.id} style={box.card}>
            <View style={box.between}><Words style={text.strong}>{one.name}</Words><Label style={text.title}>{rupees(one.pricePaise)}</Label></View>
            <Words>{[`${one.days} days`, one.grams > 0 && `${one.grams / 1000} kg washing`, one.pieces > 0 && `${one.pieces} items ironed`, `${one.pickups} pickups`].filter(Boolean).join(' · ')}</Words>
            <Words style={text.small}>{`Extra weight ${rupees(one.extraKgPaise)} per kg${one.maxPauseDays ? ` · can be paused for ${one.maxPauseDays} days` : ''}`}</Words>
            <Button label="Choose this plan" onPress={() => setPlanId(one.id)} />
          </View>
        ))}

        <Head title="Good to know" />
        <View style={box.card}>
          {shop.preferences.length > 0 && <Words>{`You can ask for: ${shop.preferences.map(({ id, pricePaise }) => `${preferenceNames[id]}${pricePaise ? ` (${rupees(pricePaise)})` : ''}`).join(', ')}.`}</Words>}
          <Words>{kind === 'visit' ? 'The professional checks the work at your home. You approve the price before it starts.' : 'The shop checks and weighs everything, and asks you before it charges more.'}</Words>
          {shop.damagePolicy !== '' && <Words>{`If something is damaged: ${shop.damagePolicy}`}</Words>}
        </View>
        {shop.reviews.length > 0 && <Head title="Reviews" />}
        {shop.reviews.map((review) => (
          <View key={review.id} style={box.card}>
            <View style={box.between}><Words style={text.strong}>{review.name}</Words><Words>{'★'.repeat(review.stars)}</Words></View>
            {review.text !== '' && <Words>{review.text}</Words>}
            {review.reply !== '' && <Words style={text.small}>{`Shop: ${review.reply}`}</Words>}
            <Words style={text.small}>{dayText(dayOf(review.createdAt), today)}</Words>
          </View>
        ))}
      </ScrollView>
      {cart && <CartBar count={cart.lines.length} name={shop.name} onPress={() => { pickCart(cart); open({ name: 'cart' }) }} paise={cartPaise(cart)} />}
      {area && <AreaSheet onClose={() => setArea(undefined)} onSave={(quantity) => { setLine(shop, kind, { quantity, rate: area }); setArea(undefined) }} rate={area} />}
      {plan && <BuySheet onClose={() => setPlanId(undefined)} plan={plan} />}
    </View>
  )
}

function AreaSheet({ rate, onSave, onClose }: { rate: RateDto; onSave: (quantity: number) => void; onClose: () => void }) {
  const [width, setWidth] = useState('')
  const [length, setLength] = useState('')
  const quantity = areaOf(Number(width), Number(length))
  return (
    <Sheet footer={<Button disabled={!quantity} label={quantity ? `Add ${quantityText(quantity, 'sqft')} for ${rupees(Math.round((rate.pricePaise * quantity) / 1000))}` : 'Add'} onPress={() => onSave(quantity)} />} onClose={onClose} title={rate.name}>
      <View style={box.row}>
        <Field keyboardType="decimal-pad" label="Width in feet" maxLength={5} onChangeText={setWidth} style={box.fill} value={width} /><Field keyboardType="decimal-pad" label="Length in feet" maxLength={5} onChangeText={setLength} style={box.fill} value={length} />
      </View>
      <Words>The shop measures it again and asks you when it is different.</Words>
    </Sheet>
  )
}

const styles = themed(() => ({
  end: { paddingBottom: 96 },
  photo: { borderRadius: 18, height: 170, marginRight: 10, width: 260 },
  only: { borderRadius: 18, height: 170, width: '100%' },
  add: { alignItems: 'center', backgroundColor: color.purple, borderRadius: 12, height: 40, justifyContent: 'center', minWidth: 76, paddingHorizontal: 14 },
  addText: { color: color.white, fontSize: 14, fontWeight: '700' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  stepper: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  quantity: { color: color.text, fontSize: 14, fontWeight: '700', minWidth: 58, textAlign: 'center' },
}))
