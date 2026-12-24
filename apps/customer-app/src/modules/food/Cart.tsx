import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactElement } from 'react'
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { ApiRequestError } from '@shared/contracts/http'
import { foodOrderSchema, quoteSchema } from '@shared/contracts/food'
import type { Bill, Quote } from '@shared/contracts/food'
import { api } from '../../api'
import { Appear, Button, Icon, Label, color } from '../../ui'
import { iconOf } from '../../kit/Addresses'
import { fetchOffers } from './Restaurant'
import { describeOffer, rupees, stepLine, totalOf } from './model'
import type { Cart } from './model'
import { Chip, Failed, Field, Footer, FoodMark, Header, Loading, Option, Press, SectionTitle, Sheet, Skeleton, Stepper, TextLink, Tile, Words, box, icons, text, tint } from './parts'
import { useFood } from './store'
import type { SavedAddress } from '../../kit/addressBook'
import { messageOf, useLoad } from '../../kit/useLoad'

const tips = [0, 2000, 3000, 5000]

export function CartPage() {
  const { back, cart, setCart } = useFood()
  const clear = () =>
    Alert.alert('Clear the cart?', 'All dishes will be removed.', [
      { style: 'cancel', text: 'Keep' },
      { onPress: () => setCart(null), style: 'destructive', text: 'Clear' },
    ])
  return (
    <>
      <Header
        onBack={back}
        right={
          cart && (
            <Press accessibilityLabel="Clear the cart" onPress={clear} style={styles.clear}>
              <Icon size={15} source={icons.trash} tint={color.error} />
              <Label style={styles.clearText}>Clear</Label>
            </Press>
          )
        }
        title="My cart"
      />
      {cart ? (
        <Checkout cart={cart} />
      ) : (
        <View style={styles.empty}>
          <View style={styles.ringOuter}>
            <View style={styles.ringMiddle}>
              <View style={styles.ringInner}>
                <Icon size={44} source={icons.bag} tint={color.purple} />
              </View>
            </View>
          </View>
          <Label style={styles.emptyTitle}>Your cart is empty</Label>
          <Words style={styles.emptyText}>Add dishes from a restaurant to see them here.</Words>
          <View style={styles.emptyButton}>
            <Button icon={icons.utensils} label="Browse food" onPress={back} />
          </View>
        </View>
      )}
    </>
  )
}

/** Asks the server for the bill whenever something in the order changes. */
function useQuote(cart: Cart, address: SavedAddress | undefined, couponCode: string, tipPaise: number) {
  const body = useMemo(
    () =>
      address && {
        couponCode,
        lines: cart.lines.map(({ itemId, variantId, quantity, addons }) => ({
          addons: addons.map(({ id }) => ({ id, quantity: 1 })),
          itemId,
          quantity,
          variantId,
        })),
        restaurantId: cart.restaurantId,
        tipPaise,
      },
    [address, cart, couponCode, tipPaise]
  )
  const [answer, setAnswer] = useState<{ body: typeof body; quote?: Quote; error?: string }>()

  const ask = useCallback(async () => {
    if (!body || !address) return undefined
    try {
      const quote = await api('/food/quote', quoteSchema, {
        body: { ...body, location: address.location },
        method: 'POST',
      })
      return { body, quote }
    } catch (error) {
      return { body, error: messageOf(error) }
    }
  }, [address, body])

  useEffect(() => {
    let isCurrent = true
    const timer = setTimeout(() => void ask().then((next) => isCurrent && next && setAnswer(next)), 250)
    return () => {
      isCurrent = false
      clearTimeout(timer)
    }
  }, [ask])

  const isFresh = answer !== undefined && answer.body === body
  return {
    body,
    error: isFresh ? answer.error : undefined,
    isFresh,
    quote: answer?.quote,
    refresh: async () => {
      const next = await ask()
      if (next) setAnswer(next)
    },
  }
}

function Checkout({ cart }: { cart: Cart }) {
  const { address, back, open, reset, setCart, setLines, user } = useFood()
  const [couponCode, setCouponCode] = useState('')
  const [tipPaise, setTip] = useState(0)
  const [note, setNote] = useState('')
  const [sendCutlery, setCutlery] = useState(false)
  const [choosingCoupon, setChoosingCoupon] = useState(false)
  const [placing, setPlacing] = useState(false)
  const [refused, setRefused] = useState('')
  const { body, error, isFresh, quote, refresh } = useQuote(cart, address, couponCode, tipPaise)

  const coupon = isFresh ? quote?.coupon : undefined
  const problem = error || (isFresh ? quote?.problem : '') || ''
  const isReady = isFresh && quote !== undefined && !problem && (!coupon || coupon.isApplied)

  const place = async () => {
    if (!isReady || !body || !address) return
    setPlacing(true)
    setRefused('')
    try {
      const order = await api('/food/orders', foodOrderSchema, {
        body: {
          ...body,
          address,
          customerName: user.name,
          expectedTotalPaise: quote.bill.totalPaise,
          note: note.trim(),
          paymentMethod: 'cash',
          sendCutlery,
        },
        headers: { 'Idempotency-Key': cart.orderKey },
        method: 'POST',
      })
      setCart(null)
      reset({ name: 'placed', id: order.id })
    } catch (e) {
      setRefused(messageOf(e))
      setPlacing(false)
      if (e instanceof ApiRequestError) void refresh() // a price or the menu may have changed
    }
  }

  const chevron = (shade = color.textMuted) => (
    <View style={styles.right}>
      <Icon size={18} source={icons.chevron} tint={shade} />
    </View>
  )

  const blocks: (ReactElement | false | undefined)[] = [
    <Press accessibilityLabel={`${cart.restaurantName}. Add more dishes`} key="shop" onPress={back} style={[styles.card, box.row]}>
      <Tile icon={icons.store} size={48} />
      <View style={box.fill}>
        <Label adjustsFontSizeToFit={false} style={styles.name}>
          {cart.restaurantName}
        </Label>
        <Label style={styles.more}>+ Add more dishes</Label>
      </View>
      {chevron()}
    </Press>,

    ...cart.lines.map((line) => (
      <View key={line.key} style={styles.card}>
        <View style={styles.lineTop}>
          <View style={styles.lineMark}>
            <FoodMark type={line.foodType} />
          </View>
          <View style={box.fill}>
            <Words style={styles.name}>
              {line.name}
              {line.variantName && ` (${line.variantName})`}
            </Words>
            {line.addons.length > 0 && <Words style={text.small}>{line.addons.map((a) => a.name).join(', ')}</Words>}
            <Words style={text.small}>{rupees(line.unitPaise)} each</Words>
          </View>
        </View>
        <View style={box.between}>
          <Label style={styles.linePrice}>{rupees(line.unitPaise * line.quantity)}</Label>
          <Stepper name={line.name} onStep={(by) => setLines((now) => stepLine(now, line.key, by))} quantity={line.quantity} />
        </View>
      </View>
    )),

    <Press
      accessibilityLabel={couponCode ? `Coupon ${couponCode}. Remove` : 'Apply a coupon'}
      key="coupon"
      onPress={() => (couponCode ? setCouponCode('') : setChoosingCoupon(true))}
      style={[styles.card, styles.coupon, box.row]}
    >
      <Tile icon={icons.coupon} ink={color.white} shade={color.purple} size={48} />
      <View style={box.fill}>
        <Label style={styles.name}>{couponCode || 'Apply coupon'}</Label>
        {coupon ? (
          <Words style={coupon.isApplied ? styles.good : text.error}>
            {coupon.isApplied ? `You save ${rupees(quote?.bill.discountPaise ?? 0)}` : coupon.message}
          </Words>
        ) : (
          <Label style={text.small}>Save more on this order</Label>
        )}
      </View>
      {couponCode ? <Label style={styles.remove}>Remove</Label> : chevron(color.purple)}
    </Press>,

    <View key="address" style={styles.section}>
      <SectionTitle
        icon={icons.pin}
        right={<TextLink label={address ? 'Change' : 'Add'} onPress={() => open({ name: 'addresses' })} />}
        title="Deliver to"
      />
      <Press onPress={() => open({ name: 'addresses' })} style={[styles.card, box.row]}>
        <Tile icon={address ? iconOf(address.label) : icons.pin} />
        <View style={box.fill}>
          <Label style={styles.name}>{address ? address.label || 'Address' : 'Where should we deliver?'}</Label>
          <Words style={text.small}>
            {address ? `${address.line}, ${address.city} ${address.pincode}` : 'Add an address to see the bill.'}
          </Words>
        </View>
        {chevron()}
      </Press>
    </View>,

    <View key="tip" style={styles.section}>
      <SectionTitle icon={icons.bike} title="Tip your delivery partner" />
      <View style={styles.tips}>
        {tips.map((tip) => (
          <Chip key={tip} label={tip ? rupees(tip) : 'No tip'} on={tip === tipPaise} onPress={() => setTip(tip)} />
        ))}
      </View>
      <Words style={text.small}>All of it goes to them.</Words>
    </View>,

    <View key="note" style={styles.section}>
      <SectionTitle icon={icons.utensils} title="For the restaurant" />
      <View style={styles.card}>
        <Field label="Note (optional)" maxLength={300} onChangeText={setNote} placeholder="Less spicy, no onion..." value={note} />
        <Option label="Send cutlery" on={sendCutlery} onPress={() => setCutlery(!sendCutlery)} role="checkbox" />
      </View>
    </View>,

    <View key="pay" style={styles.section}>
      <SectionTitle icon={icons.wallet} title="Payment method" />
      <View style={[styles.card, styles.chosen, box.row]}>
        <Tile icon={icons.wallet} />
        <View style={box.fill}>
          <Label style={styles.name}>Cash on delivery</Label>
          <Words style={text.small}>Pay the delivery partner. Online payment is not available yet.</Words>
        </View>
        <View style={styles.tick}>
          <Icon size={14} source={icons.check} tint={color.white} />
        </View>
      </View>
    </View>,

    address && (quote || !error) && (
      <View key="bill" style={styles.section}>
        <SectionTitle icon={icons.receipt} title="Bill details" />
        {quote ? <BillCard bill={quote.bill} isOld={!isFresh || Boolean(error)} /> : <Skeleton height={150} radius={22} />}
      </View>
    ),
  ]

  return (
    <>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {blocks.map(
          (block, i) =>
            block && (
              <Appear delay={Math.min(i, 6) * 40} key={block.key}>
                {block}
              </Appear>
            )
        )}
      </ScrollView>

      <Footer problem={problem || refused}>
        {address ? (
          <Button
            busy={placing || (!isFresh && !error)}
            disabled={!isReady}
            label={quote ? `Place order · ${rupees(quote.bill.totalPaise)}` : 'Place order'}
            onPress={() => void place()}
          />
        ) : (
          <Button icon={icons.pin} label="Add delivery address" onPress={() => open({ name: 'addresses' })} />
        )}
      </Footer>
      {choosingCoupon && (
        <Coupons
          itemsPaise={totalOf(cart.lines)}
          onChoose={(code) => {
            setCouponCode(code)
            setChoosingCoupon(false)
          }}
          onClose={() => setChoosingCoupon(false)}
          restaurantId={cart.restaurantId}
        />
      )}
    </>
  )
}

function Coupons({
  restaurantId,
  itemsPaise,
  onChoose,
  onClose,
}: {
  restaurantId: string
  itemsPaise: number
  onChoose: (code: string) => void
  onClose: () => void
}) {
  const load = useCallback(() => fetchOffers(restaurantId), [restaurantId])
  const { data, error, reload } = useLoad(load)
  const [code, setCode] = useState('')
  return (
    <Sheet onClose={onClose} title="Apply coupon">
      <View style={styles.codeRow}>
        <Field
          autoCapitalize="characters"
          autoCorrect={false}
          label="Have a code?"
          maxLength={20}
          onChangeText={(value) => setCode(value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          style={box.fill}
          value={code}
        />
        <Chip label="APPLY" on={code.length >= 3} onPress={() => code.length >= 3 && onChoose(code)} />
      </View>
      <Label style={styles.name}>Available coupons</Label>
      {!data ? (
        error ? (
          <Failed error={error} onRetry={() => void reload()} />
        ) : (
          <Loading />
        )
      ) : data.length === 0 ? (
        <Words>There are no offers right now.</Words>
      ) : (
        data.map((offer) => {
          const missing = offer.minOrderPaise - itemsPaise
          return (
            <Pressable
              accessibilityRole="button"
              disabled={missing > 0}
              key={offer.code}
              onPress={() => onChoose(offer.code)}
              style={({ pressed }) => [styles.card, styles.offer, box.row, missing > 0 && styles.old, pressed && styles.pressed]}
            >
              <Tile icon={icons.coupon} />
              <View style={box.fill}>
                <Label style={styles.code}>{offer.code}</Label>
                <Words>{describeOffer(offer)}</Words>
                {missing > 0 && <Words style={text.error}>Add dishes for {rupees(missing)} more to use it.</Words>}
              </View>
              <Label style={[styles.apply, missing > 0 && styles.muted]}>APPLY</Label>
            </Pressable>
          )
        })
      )}
    </Sheet>
  )
}

/** Every line of the bill, in the order it adds up. */
export function BillCard({ bill, isOld = false, total = 'To pay' }: { bill: Bill; isOld?: boolean; total?: string }) {
  const lines: [name: string, paise: number][] = [
    ['Item total', bill.itemsPaise],
    ['Packaging', bill.packagingPaise],
    ['GST', bill.gstPaise],
    ['Delivery fee', bill.deliveryPaise],
    ['Platform fee (with GST)', bill.platformFeePaise + bill.platformFeeGstPaise],
    ['Tip', bill.tipPaise],
    ['Round off', bill.roundOffPaise],
  ]
  return (
    <View style={[styles.card, styles.bill, isOld && styles.old]}>
      {lines
        .filter(([, paise]) => paise !== 0)
        .map(([name, paise]) => (
          <View key={name} style={box.between}>
            <Words style={styles.billName}>{name}</Words>
            <Words style={styles.billAmount}>{rupees(paise)}</Words>
          </View>
        ))}
      {bill.waivedDeliveryPaise > 0 && (
        <View style={box.between}>
          <Words style={styles.billName}>Delivery fee</Words>
          <Words style={styles.good}>
            FREE <Words style={styles.struck}>{rupees(bill.waivedDeliveryPaise)}</Words>
          </Words>
        </View>
      )}
      {bill.discountPaise > 0 && (
        <View style={[box.between, styles.saving]}>
          <Words style={styles.good}>Coupon</Words>
          <Words style={styles.good}>{rupees(-bill.discountPaise)}</Words>
        </View>
      )}
      <View style={[box.between, styles.total]}>
        <Label style={styles.totalName}>{total}</Label>
        <Label style={styles.totalAmount}>{rupees(bill.totalPaise)}</Label>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  content: { gap: 14, padding: 16, paddingBottom: 28 },
  card: {
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 22,
    borderWidth: 1,
    boxShadow: '0px 4px 10px #503CB40F',
    gap: 10,
    padding: 14,
  },
  section: { gap: 10 },
  name: { color: color.text, fontSize: 15, fontWeight: '700', lineHeight: 20 },
  more: { color: color.purple, fontSize: 12.5, fontWeight: '600' },
  right: { transform: [{ rotate: '-90deg' }] },

  clear: {
    alignItems: 'center',
    backgroundColor: tint.red,
    borderRadius: 20,
    flexDirection: 'row',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
  },
  clearText: { color: color.error, fontSize: 13, fontWeight: '700' },

  lineTop: { flexDirection: 'row', gap: 10 },
  lineMark: { paddingTop: 3 },
  linePrice: { color: color.text, fontSize: 18, fontWeight: '700' },

  coupon: { backgroundColor: tint.purple, boxShadow: 'none', minHeight: 72 },
  remove: { color: color.error, fontSize: 13, fontWeight: '700' },
  good: { color: tint.greenText, fontWeight: '600' },
  tips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chosen: { backgroundColor: '#F7F4FF', borderColor: color.purple },
  tick: {
    alignItems: 'center',
    backgroundColor: color.success,
    borderRadius: 11,
    height: 22,
    justifyContent: 'center',
    width: 22,
  },

  bill: { gap: 8, padding: 16 },
  old: { opacity: 0.5 },
  billName: { fontSize: 13.5 },
  billAmount: { color: color.navy, fontSize: 13.5, fontWeight: '600' },
  struck: { textDecorationLine: 'line-through' },
  saving: { backgroundColor: tint.green, borderRadius: 14, minHeight: 40, paddingHorizontal: 12 },
  total: { borderTopColor: color.line, borderTopWidth: 1, marginTop: 2, paddingTop: 12 },
  totalName: { color: color.text, fontSize: 15, fontWeight: '700' },
  totalAmount: { color: tint.greenText, fontSize: 20, fontWeight: '800' },

  empty: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: 24 },
  ringOuter: {
    alignItems: 'center',
    borderColor: color.line,
    borderRadius: 84,
    borderWidth: 1,
    height: 168,
    justifyContent: 'center',
    width: 168,
  },
  ringMiddle: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 70,
    borderWidth: 1,
    height: 140,
    justifyContent: 'center',
    width: 140,
  },
  ringInner: {
    alignItems: 'center',
    backgroundColor: tint.purple,
    borderRadius: 56,
    height: 112,
    justifyContent: 'center',
    width: 112,
  },
  emptyTitle: { color: color.text, fontSize: 18, fontWeight: '700', marginTop: 20 },
  emptyText: { marginTop: 4, textAlign: 'center' },
  emptyButton: { alignSelf: 'stretch', marginTop: 20 },

  codeRow: { alignItems: 'flex-end', flexDirection: 'row', gap: 10 },
  offer: { borderStyle: 'dashed', boxShadow: 'none' },
  code: { color: color.purple, fontSize: 15.5, fontWeight: '800' },
  apply: { color: color.purple, fontSize: 13.5, fontWeight: '700' },
  muted: { color: color.textMuted },
})
