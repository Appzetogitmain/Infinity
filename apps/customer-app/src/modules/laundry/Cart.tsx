import { useCallback, useEffect, useRef, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { ApiRequestError } from '@shared/contracts/http'
import { conflictIn, orderSchema, preferenceNames, previewSchema, quantityText, shopPageSchema, subscriptionSchema } from '@shared/contracts/laundry'
import type { PreferenceId, Window } from '@shared/contracts/laundry'
import { z } from 'zod'
import { api } from '../../api'
import { newId, rupees } from '../../kit/format'
import { BillCard, Chip, Chips, Field, Footer, Header, IconButton, Notice, Option, Sheet, SkeletonList, TextLink, Words, box, icons, text } from '../../kit/parts'
import { useLoad } from '../../kit/useLoad'
import { Button, Icon, Label, color, themed } from '../../ui'
import { dayOf, dayText, hoursText } from './model'
import type { Cart } from './model'
import { Photos } from './parts'
import { reasonOf, useAction, useLaundry } from './store'

const plansSchema = z.array(subscriptionSchema)
const fetchPlans = () => api('/laundry/subscriptions', plansSchema)

export function CartPage() {
  const { back, cart, open } = useLaundry()
  if (cart) return <Checkout cart={cart} key={cart.shopId} />
  return (
    <View style={box.fill}>
      <Header onBack={back} title="Your cart" />
      <Notice action={{ label: 'Find a shop', onPress: () => open({ name: 'shops', title: 'Shops near you' }) }} body="Add what we should clean." icon={icons.bag} title="Your cart is empty" />
    </View>
  )
}

type Form = {
  bags: number
  coupon: string
  isExpress: boolean
  isSelfCollect: boolean
  isSelfDrop: boolean
  limit: string
  noPlan: boolean
  note: string
  payBy: 'online' | 'cash'
  photos: string[]
  returnId?: string
  start?: Window
  typed: string
  wishes: PreferenceId[]
}
const blank: Form = { bags: 1, coupon: '', isExpress: false, isSelfCollect: false, isSelfDrop: false, limit: '', noPlan: false, note: '', payBy: 'online', photos: [], typed: '', wishes: [] }

function Checkout({ cart }: { cart: Cart }) {
  const { back, book, carts, dropCart, open, pickCart, reset, step } = useLaundry()
  const loadShop = useCallback(() => api(`/laundry/shops/${cart.shopId}`, shopPageSchema), [cart.shopId])
  const { data: shop } = useLoad(loadShop, 0, `laundry-shop-${cart.shopId}`)
  const plans = useLoad(fetchPlans, 0, 'laundry-plans')
  const { busy, error, run, setError } = useAction()
  const [form, setForm] = useState(blank)
  const [today] = useState(() => dayOf(Date.now()))
  const [isChoosing, setChoosing] = useState(false)
  const [oldPaise, setOldPaise] = useState<number>()
  /** The same order sent again has the same key, so it is never booked twice. */
  const sent = useRef({ body: '', key: '' })
  const set = (change: Partial<Form>) => {
    setForm((now) => ({ ...now, ...change }))
    setError('')
  }

  const isVisit = cart.kind === 'visit'
  const here = book?.address
  const addresses = book ? [...(book.here ? [book.here] : []), ...book.addresses] : []
  const returnTo = addresses.find(({ id }) => id === form.returnId) ?? here
  const plan = plans.data?.find((one) => one.shop.id === cart.shopId && one.status === 'active' && !one.isPaused)
  const isInPlan = cart.lines.some(({ rate }) => (rate.service === 'wash_fold' && rate.unit === 'kg') || (rate.service === 'steam_ironing' && rate.unit === 'piece'))
  const usesPlan = plan !== undefined && isInPlan && !form.noPlan
  const hasKilos = cart.lines.some(({ rate }) => rate.unit === 'kg')
  const isConcierge = cart.lines.some(({ rate }) => rate.service === 'concierge')
  const needsAddress = !form.isSelfDrop && !here

  const wanted = {
    coupon: form.coupon, isExpress: form.isExpress, isFirm: cart.isFirm, isSelfCollect: form.isSelfCollect, isSelfDrop: form.isSelfDrop, kind: cart.kind, lines: cart.lines.map(({ quantity, rate }) => ({ quantity, rateId: rate.id })),
    pickupAddress: form.isSelfDrop ? null : (here ?? null), preferences: form.wishes, returnAddress: isVisit || form.isSelfCollect ? null : (returnTo ?? null), shopId: cart.shopId, subscriptionId: usesPlan ? plan.id : null,
  }
  const [asked, setAsked] = useState('')
  const load = useCallback(
    async () => (asked ? api('/laundry/preview', previewSchema, { body: JSON.parse(asked), method: 'POST' }).catch((e: unknown) => { throw new Error(reasonOf(e), { cause: e }) }) : undefined),
    [asked]
  )
  const seen = useLoad(load)
  const free = (seen.data?.days ?? []).filter(({ hours }) => hours.length)
  const isFree = ({ day, hour }: Window) => free.some((one) => one.day === day && one.hours.includes(hour))
  const start = form.start && isFree(form.start) ? form.start : free[0] && { day: free[0].day, hour: free[0].hours[0]! }
  const now = JSON.stringify({ ...wanted, start: start ?? null })
  useEffect(() => {
    // Several taps in a row are one question to the server.
    const timer = setTimeout(() => setAsked(now), 300)
    return () => clearTimeout(timer)
  }, [now])
  const bill = seen.data?.bill
  const isFresh = asked === now && !seen.isLoading
  const problem = error || seen.error || seen.data?.problem || ''

  const priceOf = ({ id, unit }: Cart['lines'][number]['rate']) => {
    if (unit === 'quote') return 'Price after inspection'
    const line = seen.data?.lines.find(({ rateId }) => rateId === id)
    return !line ? '' : line.linePaise === 0 && usesPlan ? 'In your plan' : rupees(line.linePaise)
  }

  const place = () =>
    void run(async () => {
      if (!bill || !start) return
      const body = { ...wanted, bags: form.bags, expectedPaise: bill.totalPaise, note: form.note.trim(), payBy: form.payBy, photos: form.photos, spendLimitPaise: isConcierge ? Math.round(Number(form.limit || 0) * 100) : 0, start }
      const asText = JSON.stringify(body)
      if (sent.current.body !== asText) sent.current = { body: asText, key: newId() }
      try {
        const order = await api('/laundry/orders', orderSchema, { body, headers: { 'Idempotency-Key': sent.current.key }, method: 'POST' })
        dropCart(cart.shopId)
        reset({ id: order.id, name: 'order' })
      } catch (e) {
        if (e instanceof ApiRequestError && e.status === 409) {
          // The price or the time is another one by now. Both are shown, and nothing was booked.
          if (e.code === 'PRICE_CHANGED') setOldPaise(bill.totalPaise)
          await seen.reload()
        }
        throw e
      }
    })

  return (
    <View style={box.fill}>
      <Header onBack={back} title={isVisit ? 'Book a visit' : 'Schedule a pickup'} />
      <ScrollView contentContainerStyle={box.content} keyboardShouldPersistTaps="handled">
        <View style={box.card}>
          <View style={box.between}>
            <Words style={[text.title, box.fill]}>{cart.shopName}</Words>
            <TextLink label="Add more" onPress={() => open({ id: cart.shopId, name: 'shop' })} />
          </View>
          {cart.lines.map(({ rate, quantity }) => (
            <View key={rate.id} style={box.row}>
              <View style={box.fill}>
                <Words style={text.strong}>{rate.name}</Words>
                <Words style={text.small}>{priceOf(rate)}</Words>
              </View>
              <IconButton icon={icons.minus} label={`Less ${rate.name}`} onPress={() => step({ id: cart.shopId, name: cart.shopName }, cart.kind, rate, -1)} />
              <Label style={styles.quantity}>{quantityText(quantity, rate.unit)}</Label>
              <IconButton icon={icons.plus} label={`More ${rate.name}`} onPress={() => step({ id: cart.shopId, name: cart.shopName }, cart.kind, rate, 1)} />
            </View>
          ))}
          {hasKilos && <Option label="I do not know the weight" on={!cart.isFirm} onPress={() => pickCart({ ...cart, isFirm: !cart.isFirm })} role="checkbox" />}
          <Words style={text.small}>{isVisit ? 'The professional checks the size at your home. You approve the price before the work starts.' : 'We confirm the weight and ask you before charging more.'}</Words>
        </View>
        {carts.length > 1 && (
          <View style={box.card}>
            <Words>You have saved carts of other shops. Each shop is its own order.</Words>
            {carts.slice(1).map((other) => <TextLink key={other.shopId} label={`Open the cart of ${other.shopName}`} onPress={() => pickCart(other)} />)}
          </View>
        )}

        <View style={box.card}>
          <Words style={text.strong}>{isVisit ? 'Where should we come?' : 'Pickup and return'}</Words>
          {!isVisit && shop?.takesSelfDrop && <Option label="I bring it to the shop" on={form.isSelfDrop} onPress={() => set({ isSelfDrop: !form.isSelfDrop })} role="checkbox" />}
          {!form.isSelfDrop && <Place address={here} label={isVisit ? 'Visit at' : 'Collect from'} onChange={() => open({ name: 'addresses' })} />}
          {!isVisit && shop?.takesSelfDrop && <Option label="I fetch it at the shop" on={form.isSelfCollect} onPress={() => set({ isSelfCollect: !form.isSelfCollect })} role="checkbox" />}
          {!isVisit && !form.isSelfCollect && <Place address={returnTo} label="Bring back to" onChange={() => (addresses.length ? setChoosing(true) : open({ name: 'addresses' }))} />}
        </View>

        {!needsAddress && (
          <View style={box.card}>
            <Words style={text.strong}>{isVisit ? 'When?' : form.isSelfDrop ? 'When do you bring it?' : 'When should we collect it?'}</Words>
            {!seen.data ? (seen.error ? null : <SkeletonList heights={[40, 40]} />) : (
              <>
                <Chips>{free.map(({ day, hours }) => <Chip key={day} label={dayText(day, today)} on={start?.day === day} onPress={() => set({ start: { day, hour: hours.includes(start?.hour ?? -1) ? start!.hour : hours[0]! } })} />)}</Chips>
                <Chips>{free.find(({ day }) => day === start?.day)?.hours.map((hour) => <Chip key={hour} label={hoursText(hour)} on={start?.hour === hour} onPress={() => set({ start: { day: start!.day, hour } })} />)}</Chips>
                {!free.length && <Words>No free time in the next days.</Words>}
                {!isVisit && seen.data.due && <Words style={styles.good}>{`${form.isSelfCollect ? 'Ready' : 'Back'} by ${dayText(seen.data.due.day, today)}, ${hoursText(seen.data.due.hour)}`}</Words>}
              </>
            )}
            {shop?.hasExpress && !isVisit && <Option label={`Express: ready in ${shop.expressHours} hours`} on={form.isExpress} onPress={() => set({ isExpress: !form.isExpress })} price={shop.expressBps ? `+ ${shop.expressBps / 100}%` : 'Express price'} role="checkbox" />}
          </View>
        )}

        {shop && shop.preferences.length > 0 && !isVisit && (
          <View style={box.card}>
            <Words style={text.strong}>How should we do it?</Words>
            {shop.preferences.map(({ id, pricePaise }) => (
              <Option key={id} label={preferenceNames[id]} on={form.wishes.includes(id)} price={pricePaise ? `+ ${rupees(pricePaise)}` : 'Free'} role="checkbox"
                // The last choice counts when two cannot both be done, such as folded and on hangers.
                onPress={() => set({ wishes: form.wishes.includes(id) ? form.wishes.filter((one) => one !== id) : [...form.wishes.filter((one) => !conflictIn([one, id])), id] })} />
            ))}
            <Words style={text.small}>If the care label does not allow a wish, the shop asks you first.</Words>
          </View>
        )}

        <View style={box.card}>
          {!isVisit && (
            <View style={box.between}>
              <Words style={text.strong}>How many bags?</Words>
              <View style={box.row}>
                <IconButton icon={icons.minus} label="One bag less" onPress={() => set({ bags: Math.max(1, form.bags - 1) })} />
                <Label style={styles.quantity}>{String(form.bags)}</Label>
                <IconButton icon={icons.plus} label="One bag more" onPress={() => set({ bags: Math.min(30, form.bags + 1) })} />
              </View>
            </View>
          )}
          {isConcierge && <Field keyboardType="number-pad" label="How much may we spend for you? (₹)" maxLength={6} onChangeText={(limit) => set({ limit: limit.replace(/\D/g, '') })} value={form.limit} />}
          <Field label={isVisit ? 'What should we know? Size, material, access' : 'Notes for the shop (optional)'} maxLength={500} multiline onChangeText={(note) => set({ note })} value={form.note} />
          <Photos label={isVisit ? 'Photos of the work' : 'Photos (optional)'} onChange={(photos) => set({ photos })} photos={form.photos} />
        </View>

        {plan && isInPlan && (
          <View style={box.card}>
            <Option label={`Use my plan: ${plan.name}`} on={usesPlan} onPress={() => set({ noPlan: !form.noPlan })} role="checkbox" />
            <Words style={text.small}>{`Left: ${[plan.grams > 0 && `${Math.max(0, plan.grams - plan.usedGrams) / 1000} kg`, plan.pieces > 0 && `${Math.max(0, plan.pieces - plan.usedPieces)} items to iron`, `${Math.max(0, plan.pickups - plan.usedPickups)} pickups`].filter(Boolean).join(', ')}. Extra weight ${rupees(plan.extraKgPaise)} per kg.`}</Words>
          </View>
        )}
        <View style={box.card}>
          <View style={styles.coupon}>
            <Field autoCapitalize="characters" autoCorrect={false} label="Coupon" maxLength={20} onChangeText={(typed) => set({ typed })} style={box.fill} value={form.typed} />
            <TextLink label={form.coupon ? 'Remove' : 'Apply'} onPress={() => set(form.coupon ? { coupon: '', typed: '' } : { coupon: form.typed.trim().toUpperCase() })} />
          </View>
          {form.coupon !== '' && (bill?.discountPaise ?? 0) > 0 && <Words style={styles.good}>{`${form.coupon} takes ${rupees(bill!.discountPaise)} off`}</Words>}
        </View>
        <View accessibilityRole="radiogroup" style={box.card}>
          <Words style={text.strong}>How do you pay?</Words>
          <Option label="In the app, after you approve the final price" on={form.payBy === 'online'} onPress={() => set({ payBy: 'online' })} role="radio" />
          {shop?.takesCash && <Option label={isVisit ? 'Cash after the work' : 'Cash when it is back'} on={form.payBy === 'cash'} onPress={() => set({ payBy: 'cash' })} role="radio" />}
        </View>

        {bill && (
          <BillCard
            lines={[['Service', bill.servicePaise], [isVisit ? 'Visit' : 'Pickup', bill.pickupPaise], ['Return', bill.returnPaise], ['Platform fee', bill.platformPaise], ['Coupon', -bill.discountPaise]]}
            total={cart.isFirm && cart.lines.every(({ rate }) => rate.unit !== 'quote') ? 'Estimate' : 'Estimate so far'}
            totalPaise={bill.totalPaise}
          />
        )}
        {(seen.data?.coveredPaise ?? 0) > 0 && <Words style={styles.good}>{`Your plan covers ${rupees(seen.data!.coveredPaise)} of this order.`}</Words>}
        {oldPaise !== undefined && bill && oldPaise !== bill.totalPaise && <Words style={text.error}>{`The total was ${rupees(oldPaise)} and is ${rupees(bill.totalPaise)} now. Tap again if that is fine.`}</Words>}
        <Words style={text.small}>{isVisit ? `Cancelling is free until the professional is at your door. If you say no to the final price, no work starts${seen.data?.tripFeePaise ? ` and only the trip is charged: ${rupees(seen.data.tripFeePaise)}` : ' and you pay nothing'}.`
          : `Cancelling is free${seen.data?.tripFeePaise ? ` until a rider is on the way. Then the trip costs ${rupees(seen.data.tripFeePaise)}` : ' until your things are collected'}. If you say no to the final price, everything comes back as it was.`}</Words>
      </ScrollView>
      <Footer problem={needsAddress ? 'Choose an address first.' : problem}>
        {needsAddress ? <Button icon={icons.pin} label="Choose an address" onPress={() => open({ name: 'addresses' })} />
          : <Button busy={busy || (seen.isLoading && !seen.data)} disabled={!isFresh || !bill || !start || Boolean(seen.data?.problem) || !cart.lines.length} label={isVisit ? 'Book the visit' : form.isSelfDrop ? 'Place the order' : 'Schedule the pickup'} onPress={place} />}
      </Footer>
      {isChoosing && (
        <Sheet onClose={() => setChoosing(false)} title="Bring it back to">
          {addresses.map((address) => <Option key={address.id} label={[address.label, address.line, address.city].filter(Boolean).join(', ')} on={address.id === returnTo?.id} onPress={() => { set({ returnId: address.id }); setChoosing(false) }} role="radio" />)}
          <TextLink label="Add another address" onPress={() => { setChoosing(false); open({ name: 'new-address' }) }} />
        </Sheet>
      )}
    </View>
  )
}

function Place({ label, address, onChange }: { label: string; address: { label: string; line: string; city: string } | undefined; onChange: () => void }) {
  return (
    <Pressable accessibilityHint="Changes the address" accessibilityRole="button" onPress={onChange} style={box.row}>
      <Icon size={20} source={icons.pin} tint={color.purple} />
      <View style={box.fill}>
        <Words style={text.small}>{label}</Words>
        <Words style={text.strong}>{address ? [address.label, address.line, address.city].filter(Boolean).join(', ') : 'No address yet'}</Words>
      </View>
      <Label style={styles.change}>Change</Label>
    </Pressable>
  )
}

const styles = themed(() => ({
  quantity: { color: color.text, fontSize: 14, fontWeight: '700', minWidth: 58, textAlign: 'center' },
  good: { color: '#0B7A4B', fontWeight: '700' },
  coupon: { alignItems: 'center', flexDirection: 'row', gap: 14 },
  change: { color: color.purple, fontSize: 13, fontWeight: '700' },
}))
