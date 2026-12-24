import { useCallback, useEffect, useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ApiRequestError } from '@shared/contracts/http'
import { foodOrderSchema, quoteSchema } from '@shared/contracts/food'
import type { Bill, Quote } from '@shared/contracts/food'
import { api } from '../../api'
import { Button, Icon, Label, color } from '../../ui'
import { iconOf } from './Addresses'
import { Option } from './Customize'
import { fetchOffers } from './Restaurant'
import { describeOffer, rupees, stepLine, totalOf } from './model'
import type { Cart } from './model'
import { Chip, Failed, Field, FoodMark, Header, Loading, Notice, Sheet, Stepper, TextLink, Words, box, icons, text } from './parts'
import { useFood } from './store'
import type { SavedAddress } from './store'
import { messageOf, useLoad } from './useLoad'

const tips = [0, 2000, 3000, 5000]

export function CartPage() {
  const { back, cart } = useFood()
  return (
    <>
      <Header onBack={back} title="Your cart" />
      {cart ? (
        <Checkout cart={cart} />
      ) : (
        <Notice action={{ label: 'Find food', onPress: back }} icon={icons.bag} title="Your cart is empty" />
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
  const { bottom } = useSafeAreaInsets()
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
      reset({ name: 'order', id: order.id })
    } catch (e) {
      setRefused(messageOf(e))
      setPlacing(false)
      if (e instanceof ApiRequestError) void refresh() // a price or the menu may have changed
    }
  }

  return (
    <>
      <ScrollView contentContainerStyle={box.content} keyboardShouldPersistTaps="handled">
        <View style={box.card}>
          <Words style={text.strong}>{cart.restaurantName}</Words>
          {cart.lines.map((line) => (
            <View key={line.key} style={styles.line}>
              <FoodMark type={line.foodType} />
              <View style={box.fill}>
                <Words style={styles.lineName}>
                  {line.name}
                  {line.variantName && ` (${line.variantName})`}
                </Words>
                {line.addons.length > 0 && <Words style={text.small}>{line.addons.map((a) => a.name).join(', ')}</Words>}
                <Words style={text.small}>{rupees(line.unitPaise)} each</Words>
              </View>
              <Stepper
                name={line.name}
                onStep={(by) => setLines((now) => stepLine(now, line.key, by))}
                quantity={line.quantity}
              />
              <Label style={styles.linePrice}>{rupees(line.unitPaise * line.quantity)}</Label>
            </View>
          ))}
          <TextLink label="+ Add more dishes" onPress={back} />
        </View>

        <View style={[box.card, box.row]}>
          <Icon size={22} source={address ? iconOf(address.label) : icons.pin} tint={color.purple} />
          <View style={box.fill}>
            <Label style={text.strong}>{address ? `Deliver to ${address.label || 'address'}` : 'Where should we deliver?'}</Label>
            <Words>{address ? `${address.line}, ${address.city} ${address.pincode}` : 'Add an address to see the bill.'}</Words>
          </View>
          <TextLink label={address ? 'Change' : 'Add'} onPress={() => open({ name: 'addresses' })} />
        </View>

        <View style={[box.card, box.row]}>
          <Icon size={22} source={icons.coupon} tint={color.purple} />
          <View style={box.fill}>
            <Label style={text.strong}>{couponCode || 'Apply a coupon'}</Label>
            {coupon && (
              <Words style={coupon.isApplied ? styles.good : text.error}>
                {coupon.isApplied ? `You save ${rupees(quote?.bill.discountPaise ?? 0)}` : coupon.message}
              </Words>
            )}
          </View>
          <TextLink
            label={couponCode ? 'Remove' : 'See offers'}
            onPress={() => (couponCode ? setCouponCode('') : setChoosingCoupon(true))}
          />
        </View>

        <View style={box.card}>
          <Label style={text.strong}>Tip your delivery partner</Label>
          <Words>All of it goes to them.</Words>
          <View style={box.row}>
            {tips.map((tip) => (
              <Chip key={tip} label={tip ? rupees(tip) : 'No tip'} on={tip === tipPaise} onPress={() => setTip(tip)} />
            ))}
          </View>
        </View>

        <View style={box.card}>
          <Field
            label="Note for the restaurant (optional)"
            maxLength={300}
            onChangeText={setNote}
            placeholder="Less spicy, no onion..."
            value={note}
          />
          <Option label="Send cutlery" on={sendCutlery} onPress={() => setCutlery(!sendCutlery)} role="checkbox" />
        </View>

        {address &&
          (quote ? <BillCard bill={quote.bill} isOld={!isFresh || Boolean(error)} /> : !error && <Loading />)}

        <View style={[box.card, box.row]}>
          <Icon size={22} source={icons.wallet} tint={color.purple} />
          <View style={box.fill}>
            <Label style={text.strong}>Cash on delivery</Label>
            <Words>Pay the delivery partner. Online payment is not available yet.</Words>
          </View>
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: bottom + 12 }]}>
        {(problem || refused) !== '' && (
          <View accessibilityLiveRegion="polite">
            <Words style={text.error}>{problem || refused}</Words>
          </View>
        )}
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
      </View>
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
    <Sheet onClose={onClose} title="Coupons">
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
        <Chip label="Apply" on={code.length >= 3} onPress={() => code.length >= 3 && onChoose(code)} />
      </View>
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
              style={({ pressed }) => [box.card, pressed && styles.pressed]}
            >
              <View style={box.between}>
                <Label style={styles.code}>{offer.code}</Label>
                <Label style={[styles.apply, missing > 0 && styles.muted]}>Apply</Label>
              </View>
              <Words>{describeOffer(offer)}</Words>
              {missing > 0 && <Words style={text.error}>Add dishes for {rupees(missing)} more to use it.</Words>}
            </Pressable>
          )
        })
      )}
    </Sheet>
  )
}

/** Every line of the bill, in the order it adds up. */
export function BillCard({ bill, isOld = false, total = 'To pay' }: { bill: Bill; isOld?: boolean; total?: string }) {
  const lines: [string, number][] = [
    ['Dishes', bill.itemsPaise],
    ['Coupon', -bill.discountPaise],
    ['Packaging', bill.packagingPaise],
    ['GST', bill.gstPaise],
    ['Delivery', bill.deliveryPaise],
    ['Platform fee', bill.platformFeePaise + bill.platformFeeGstPaise],
    ['Tip', bill.tipPaise],
    ['Rounding', bill.roundOffPaise],
  ]
  return (
    <View style={[box.card, isOld && styles.old]}>
      <Label style={text.strong}>Bill</Label>
      {lines
        .filter(([, paise]) => paise !== 0)
        .map(([name, paise]) => (
          <View key={name} style={box.between}>
            <Words>{name === 'Platform fee' ? 'Platform fee (with GST)' : name}</Words>
            <Words style={paise < 0 ? styles.good : styles.amount}>{rupees(paise)}</Words>
          </View>
        ))}
      {bill.waivedDeliveryPaise > 0 && (
        <View style={box.between}>
          <Words>Delivery</Words>
          <Words style={styles.good}>
            Free <Words style={styles.struck}>{rupees(bill.waivedDeliveryPaise)}</Words>
          </Words>
        </View>
      )}
      <View style={[box.between, styles.total]}>
        <Label style={text.title}>{total}</Label>
        <Label style={text.title}>{rupees(bill.totalPaise)}</Label>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  line: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  lineName: { color: color.text, fontSize: 14.5, fontWeight: '600' },
  linePrice: { color: color.navy, fontSize: 14, fontWeight: '700', minWidth: 54, textAlign: 'right' },
  good: { color: '#0B7A4B', fontWeight: '600' },
  amount: { color: color.navy, fontWeight: '600' },
  struck: { textDecorationLine: 'line-through' },
  old: { opacity: 0.5 },
  total: { borderTopColor: color.line, borderTopWidth: 1, paddingTop: 10 },
  footer: {
    backgroundColor: color.white,
    borderTopColor: color.line,
    borderTopWidth: 1,
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  codeRow: { alignItems: 'flex-end', flexDirection: 'row', gap: 10 },
  code: { color: color.purple, fontSize: 15.5, fontWeight: '800' },
  apply: { color: color.purple, fontSize: 13.5, fontWeight: '700' },
  muted: { color: color.textMuted },
})
