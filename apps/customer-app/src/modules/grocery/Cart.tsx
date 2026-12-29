/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { ActivityIndicator, Alert, Image, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ApiRequestError } from '@shared/contracts/http'
import { groceryOrderSchema, quoteSchema } from '@shared/contracts/grocery'
import type { Bill, Quote } from '@shared/contracts/grocery'
import { api } from '../../api'
import { iconOf } from '../../kit/Addresses'
import type { SavedAddress } from '../../kit/addressBook'
import { newId, rupees } from '../../kit/format'
import { AddMoney } from '../../AddMoney'
import { allowedWay, fetchWallet, pay, payFromBalance, startPayment, usePaymentModes } from '../../kit/pay'
import { messageOf, useLoad } from '../../kit/useLoad'
import { Appear, Icon, Label } from '../../ui'
import { ProductRow } from './Cards'
import { Coupons } from './Coupons'
import { canBuy, countOf, isUnpaid, stepLine, totalOf } from './model'
import type { Cart } from './model'
import { Bone, Btn, Header, Photo, Press, Stepper, Tile, Words, box, g, icons, letters, text } from './parts'
import { useShop } from './shop'
import { useGrocery } from './store'

export function CartPage() {
  const { back, cart, setCart } = useGrocery()
  const clear = () =>
    Alert.alert('Clear the cart?', 'All products will be removed.', [
      { style: 'cancel', text: 'Keep' },
      { onPress: () => setCart(null), style: 'destructive', text: 'Clear' },
    ])
  return (
    <View style={box.page}>
      <Header
        onBack={back}
        right={
          cart && (
            <Press accessibilityLabel="Clear the cart" onPress={clear} style={styles.clear}>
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
          <Image resizeMode="contain" source={require('./images/again.webp')} style={styles.emptyPicture} />
          <Label style={styles.emptyTitle}>Your cart is empty</Label>
          <Words style={styles.emptyText}>Add products from a store to see them here.</Words>
          <View style={styles.emptyButton}>
            <Btn label="Browse groceries" onPress={back} />
          </View>
        </View>
      )}
    </View>
  )
}

/** Asks the server for the bill whenever something in the order changes. */
function useQuote(cart: Cart, address: SavedAddress | undefined, couponCode: string) {
  const body = useMemo(
    () => ({
      lines: cart.lines.map(({ packId, quantity }) => ({ packId, quantity })),
      storeId: cart.storeId,
      ...(couponCode && { couponCode }),
    }),
    [cart, couponCode]
  )
  const [answer, setAnswer] = useState<{ ask: unknown; quote?: Quote; error?: string }>()

  const ask = useCallback(async () => {
    if (!address) return undefined
    try {
      return { quote: await api('/grocery/quote', quoteSchema, { body: { ...body, location: address.location }, method: 'POST' }) }
    } catch (error) {
      return { error: messageOf(error) }
    }
  }, [address, body])

  useEffect(() => {
    let isCurrent = true
    const timer = setTimeout(() => void ask().then((next) => isCurrent && next && setAnswer({ ...next, ask })), 250)
    return () => {
      isCurrent = false
      clearTimeout(timer)
    }
  }, [ask])

  const isFresh = answer?.ask === ask
  return {
    body,
    error: isFresh ? answer.error : undefined,
    isFresh,
    quote: answer?.quote,
    refresh: async () => {
      const next = await ask()
      if (next) setAnswer({ ...next, ask })
    },
  }
}

/** "wallet" is an online order that is paid from the customer's balance straight away. */
const ways = [
  { icon: require('./images/pay-online.png'), id: 'online', name: 'Online' },
  { icon: require('./images/pay-wallet.png'), id: 'wallet', name: 'Wallet' },
  { icon: require('./images/pay-cash.png'), id: 'cash', name: 'Cash on delivery' },
] as const
type Way = (typeof ways)[number]['id']

/** The ways to pay. They open upwards, out of the bar at the bottom. */
const Ways = ({ way, shown, balance, onPick }: { way: Way; shown: typeof ways[number][]; balance: number | undefined; onPick: (way: Way) => void }) => (
  <View accessibilityRole="radiogroup" style={styles.ways}>
    {shown.map(({ icon, id, name }, i) => {
      const label = id === 'wallet' && balance !== undefined ? `${name} (${rupees(balance)})` : name
      return (
        <Appear delay={(shown.length - 1 - i) * 40} key={id}>
          <Press
            accessibilityLabel={label}
            accessibilityRole="radio"
            accessibilityState={{ checked: id === way }}
            onPress={() => onPick(id)}
            style={[styles.way, id === way && styles.wayOn]}
          >
            <Icon size={24} source={icon} tint={g.text} />
            <Label style={styles.wayName}>{label}</Label>
            {id === way && <Icon size={16} source={icons.check} tint={g.green} />}
          </Press>
        </Appear>
      )
    })}
  </View>
)

function Checkout({ cart }: { cart: Cart }) {
  const { address, back, onLocation, reset, setCart, setLines, user } = useGrocery()
  const { near, stores } = useShop()
  const { bottom } = useSafeAreaInsets()
  const [note, setNote] = useState('')
  const [placing, setPlacing] = useState(false)
  const [isPaying, setPaying] = useState(false)
  const modes = usePaymentModes()
  const [chosen, setWay] = useState<Way>('cash')
  const way = allowedWay<Way>(chosen, ['cash', 'wallet', 'online'], (one) => modes[one])
  const wayName = ways.find(({ id }) => id === way)!.name
  const [refused, setRefused] = useState('')
  const [code, setCode] = useState('')
  const { body, error, isFresh, quote, refresh } = useQuote(cart, address, code)
  const problem = error || (isFresh ? quote?.problem : '') || ''
  const [adding, setAdding] = useState(false)
  const wallet = useLoad(fetchWallet)
  const balance = wallet.data?.balancePaise
  const isShort = way === 'wallet' && balance !== undefined && quote !== undefined && balance < quote.bill.totalPaise
  const isReady = isFresh && quote !== undefined && !problem && !isShort && modes[way]

  const place = async () => {
    if (!isReady || !address) return
    setPlacing(true)
    setRefused('')
    try {
      const order = await api('/grocery/orders', groceryOrderSchema, {
        body: {
          ...body,
          // A code that gives nothing stays out, so it does not stop the order.
          couponCode: quote.coupon?.isApplied ? quote.coupon.code : undefined,
          address,
          customerName: user.name,
          expectedTotalPaise: quote.bill.totalPaise,
          note: note.trim(),
          paymentMethod: way === 'wallet' ? 'online' : way,
        },
        headers: { 'Idempotency-Key': cart.orderKey },
        method: 'POST',
      })
      if (!isUnpaid(order)) {
        setCart(null)
        return reset({ name: 'placed', id: order.id })
      }
      // Nothing can be paid now. The cart stays, for another way to pay. If cancelling fails too, the server cancels the order by itself.
      const giveUp = async (e: unknown): Promise<never> => {
        await api(`/grocery/orders/${order.id}/cancel`, groceryOrderSchema, { body: { reason: 'The online payment did not start.' }, method: 'POST' }).catch(() => {})
        setCart({ ...cart, orderKey: newId() })
        throw e
      }
      if (way === 'wallet') {
        await payFromBalance(order.id).catch(giveUp)
        setCart(null)
        return reset({ name: 'placed', id: order.id })
      }
      const start = await startPayment(order.id).catch(giveUp)
      setCart(null)
      // Its page stays when the payment is not finished, and offers to pay again.
      reset({ name: 'order', id: order.id })
      await pay(start, user.phone).then(
        () => reset({ name: 'placed', id: order.id }),
        (e: unknown) => Alert.alert('Not paid', messageOf(e))
      )
    } catch (e) {
      setRefused(messageOf(e))
      setPlacing(false)
      void wallet.reload()
      if (e instanceof ApiRequestError) void refresh() // a price or the stock may have changed
    }
  }

  const minutes = stores.find(({ id }) => id === cart.storeId)?.deliveryMinutes
  const count = countOf(cart.lines)
  // What else the same store has, for a last thing to add.
  const more = useMemo(() => {
    const shelf = near.find(({ store }) => store.id === cart.storeId)
    const names = new Map(shelf?.categories.map(({ id, name }) => [id, name]))
    return (shelf?.products ?? [])
      .filter((product) => canBuy(product) && !cart.lines.some(({ productId }) => productId === product.id))
      .map((product) => ({ aisle: names.get(product.categoryId) ?? '', product, store: shelf!.store }))
  }, [cart, near])

  const blocks: [key: string, block: ReactNode][] = [
    [
      'items',
      <View style={[box.card, styles.card]}>
        <View style={box.row}>
          <Tile icon={icons.clock} ink={g.green} shade={g.tint} size={46} />
          <View style={box.fill}>
            <Label style={styles.title}>{minutes ? `Delivery in ${minutes} minutes` : 'Your groceries'}</Label>
            <Label adjustsFontSizeToFit={false} style={text.small}>
              {count} {count === 1 ? 'item' : 'items'} from {cart.storeName}
            </Label>
          </View>
        </View>
        {cart.lines.map((line) => (
          <View key={line.packId} style={styles.line}>
            <Photo icon={icons.basket} style={styles.photo} uri={line.image} />
            <View style={box.fill}>
              <Label adjustsFontSizeToFit={false} numberOfLines={2} style={styles.lineName}>
                {line.name}
              </Label>
              <Label style={text.small}>{line.packLabel}</Label>
            </View>
            <View style={styles.lineEnd}>
              <Stepper name={line.name} onStep={(by) => setLines((now) => stepLine(now, line.packId, by))} quantity={line.quantity} />
              <Label style={styles.linePrice}>{rupees(line.pricePaise * line.quantity)}</Label>
            </View>
          </View>
        ))}
        <Press onPress={back} style={styles.add}>
          <Icon size={14} source={icons.plus} tint={g.green} />
          <Label style={styles.link}>Add more items</Label>
        </Press>
      </View>,
    ],
    [
      'more',
      more.length > 0 && (
        <View style={[box.card, styles.more]}>
          <Label accessibilityRole="header" style={[styles.title, styles.moreTitle]}>
            You might also like
          </Label>
          <ProductRow items={more} />
        </View>
      ),
    ],
    [
      'note',
      <View style={[box.card, styles.card]}>
        <Label style={styles.title}>Note for the store</Label>
        <TextInput
          accessibilityLabel="Note for the store (optional)"
          cursorColor={g.green}
          maxFontSizeMultiplier={1.2}
          maxLength={300}
          onChangeText={setNote}
          placeholder="Ripe bananas, please... (optional)"
          placeholderTextColor={g.muted}
          style={[letters, styles.note]}
          value={note}
        />
      </View>,
    ],
    [
      'coupon',
      address && (
        <Coupons
          answer={isFresh ? quote?.coupon : undefined}
          code={code}
          onCode={(next) => {
            setCode(next)
            setRefused('')
          }}
          storeId={cart.storeId}
        />
      ),
    ],
    [
      'bill',
      !address ? (
        <View style={[box.card, styles.card]}>
          <Label style={styles.title}>Bill details</Label>
          <View style={styles.billRow}>
            <Icon size={13} source={icons.receipt} tint={g.sub} />
            <Label style={styles.billName}>Items total</Label>
            <Label style={styles.billAmount}>{rupees(totalOf(cart.lines))}</Label>
          </View>
          <Words style={styles.rules}>
            {user.place
              ? 'We could not find the pincode of your place. Choose another one to order.'
              : 'Add your address to see the platform fee, GST, delivery charge and grand total.'}
          </Words>
        </View>
      ) : quote ? (
        <BillCard bill={quote.bill} isOld={!isFresh || Boolean(error)} />
      ) : (
        !error && <Bone height={150} radius={14} />
      ),
    ],
    [
      'rules',
      <View style={[box.card, styles.card]}>
        <Label style={styles.title}>Cancellation policy</Label>
        <Words style={styles.rules}>You can cancel until the store starts to pack your order. After that only the store can cancel it.</Words>
      </View>,
    ],
  ]
  const shownProblem = problem || refused || (isShort ? 'Not enough money in your wallet.' : '')
  const isBusy = placing || (!isFresh && !error)

  return (
    <>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {blocks.map(
          ([key, block], i) =>
            block && (
              <Appear delay={Math.min(i, 6) * 40} key={key}>
                {block}
              </Appear>
            )
        )}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: bottom + 10 }]}>
        {shownProblem !== '' && (
          <View accessibilityLiveRegion="polite" style={styles.problem}>
            <Words style={text.error}>{shownProblem}</Words>
            {isShort && (
              <Press onPress={() => setAdding(true)}>
                <Label style={styles.link}>Add money</Label>
              </Press>
            )}
          </View>
        )}
        {address ? (
          <>
            <Press accessibilityLabel={`Delivering to ${address.label || address.line}. Change`} onPress={onLocation} style={styles.to}>
              <Tile icon={iconOf(address.label)} ink={g.text} shade={g.chip} size={36} />
              <View style={box.fill}>
                <Label adjustsFontSizeToFit={false} style={styles.toName}>
                  Delivering to {address.label || 'your address'}
                </Label>
                <Label adjustsFontSizeToFit={false} style={text.small}>
                  {`${address.line}, ${address.city} ${address.pincode}`}
                </Label>
              </View>
              <Label style={styles.link}>Change</Label>
            </Press>
            {isPaying && (
              <Ways
                shown={ways.filter(({ id }) => modes[id])}
                balance={balance}
                onPick={(next) => {
                  setWay(next)
                  setPaying(false)
                  setRefused('')
                }}
                way={way}
              />
            )}
            <View style={styles.pay}>
              <Press
                accessibilityLabel={`Pay using ${wayName}. Change`}
                accessibilityState={{ expanded: isPaying }}
                hitSlop={8}
                onPress={() => setPaying((now) => !now)}
              >
                <View style={styles.payTop}>
                  <Label style={styles.payUsing}>PAY USING</Label>
                  <View style={!isPaying && styles.up}>
                    <Icon size={10} source={icons.caret} tint={g.sub} />
                  </View>
                </View>
                <Label style={styles.payName}>{wayName}</Label>
              </Press>
              <Press
                accessibilityLabel={quote ? `Place order, ${rupees(quote.bill.totalPaise)}` : 'Place order'}
                accessibilityState={{ busy: isBusy, disabled: !isReady }}
                disabled={!isReady || placing}
                onPress={() => void place()}
                style={[styles.place, !isReady && !isBusy && styles.placeOff]}
              >
                {quote && (
                  <View>
                    <Label style={styles.placeAmount}>{rupees(quote.bill.totalPaise)}</Label>
                    <Label style={styles.placeTotal}>TOTAL</Label>
                  </View>
                )}
                <View style={styles.placeEnd}>
                  {isBusy ? (
                    <ActivityIndicator color={g.white} />
                  ) : (
                    <>
                      <Label style={styles.placeText}>Place order</Label>
                      <View style={styles.placeMark}>
                        <Icon size={13} source={icons.caret} tint={g.white} />
                      </View>
                    </>
                  )}
                </View>
              </Press>
            </View>
          </>
        ) : (
          <View style={styles.pay}>
            <Press onPress={onLocation} style={[styles.place, styles.placeOnly]}>
              <Label style={styles.placeText}>Add delivery address</Label>
            </Press>
          </View>
        )}
      </View>
      {adding && <AddMoney onAdded={wallet.reload} onClose={() => setAdding(false)} />}
    </>
  )
}

/** Every line of the bill, as the server counted it. The fee and the GST are set in the admin, and show also when they are 0. */
export function BillCard({ bill, isOld = false }: { bill: Bill; isOld?: boolean }) {
  const lines: [name: string, icon: number, paise: number, isAlways?: boolean][] = [
    ['Items total', icons.receipt, bill.itemsPaise, true],
    ['Platform fee', icons.bag, bill.platformFeePaise, true],
    ['GST', icons.percent, bill.gstPaise + bill.platformFeeGstPaise, true],
    ['Delivery charge', icons.bike, bill.deliveryPaise],
    [`Coupon ${bill.couponCode}`, icons.percent, -bill.discountPaise],
    ['Round off', icons.tag, bill.roundOffPaise],
  ]
  return (
    <View style={[box.card, styles.bill, isOld && styles.old]}>
      <View style={styles.billRows}>
        <Label accessibilityRole="header" style={styles.title}>
          Bill details
        </Label>
        {lines
          .filter(([, , paise, isAlways]) => isAlways || paise !== 0)
          .map(([name, icon, paise], i) => (
            <View key={name} style={styles.billRow}>
              <Icon size={13} source={icon} tint={g.sub} />
              <Label style={styles.billName}>{name}</Label>
              {i === 0 && bill.savedPaise > 0 && <Label style={styles.saved}>Saved {rupees(bill.savedPaise)}</Label>}
              <Label style={styles.billAmount}>{rupees(paise)}</Label>
            </View>
          ))}
        {bill.waivedDeliveryPaise > 0 && (
          <View style={styles.billRow}>
            <Icon size={13} source={icons.bike} tint={g.sub} />
            <Label style={styles.billName}>Delivery charge</Label>
            <Label style={styles.billAmount}>
              <Label style={styles.struck}>{rupees(bill.waivedDeliveryPaise)}</Label> <Label style={styles.free}>FREE</Label>
            </Label>
          </View>
        )}
        <View style={styles.billRow}>
          <Label style={styles.total}>Grand total</Label>
          <Label style={[styles.billAmount, styles.total]}>{rupees(bill.totalPaise)}</Label>
        </View>
        {bill.cashbackPaise > 0 && (
          <Label adjustsFontSizeToFit={false} style={styles.free}>
            {rupees(bill.cashbackPaise)} cashback to your wallet after delivery
          </Label>
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  content: { gap: 12, padding: 12, paddingBottom: 24 },
  card: { padding: 12 },
  title: { color: g.text, fontSize: 15.5, fontWeight: '800', lineHeight: 21 },
  link: { color: g.green, fontSize: 13, fontWeight: '700' },

  clear: { justifyContent: 'center', minHeight: 44, paddingHorizontal: 8 },
  clearText: { color: g.danger, fontSize: 13.5, fontWeight: '700' },

  line: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingTop: 4 },
  photo: { backgroundColor: g.lineLight, borderColor: g.line, borderRadius: 12, borderWidth: 1, height: 64, width: 64 },
  lineName: { color: g.text, fontSize: 13, fontWeight: '500', lineHeight: 17 },
  lineEnd: { alignItems: 'flex-end', gap: 5 },
  linePrice: { color: g.text, fontSize: 13.5, fontWeight: '700' },
  add: { alignItems: 'center', borderTopColor: g.line, borderTopWidth: 1, flexDirection: 'row', gap: 6, justifyContent: 'center', marginBottom: -4, marginTop: 4, minHeight: 40 },
  more: { gap: 0, overflow: 'hidden', padding: 0 },
  moreTitle: { margin: 12 },

  note: { backgroundColor: g.lineLight, borderColor: g.line, borderRadius: 10, borderWidth: 1, color: g.text, fontSize: 13.5, minHeight: 46, paddingHorizontal: 12 },
  rules: { fontSize: 12.5, lineHeight: 18 },

  bill: { gap: 0, overflow: 'hidden', padding: 0 },
  old: { opacity: 0.5 },
  billRows: { gap: 9, padding: 12 },
  billRow: { alignItems: 'center', flexDirection: 'row', gap: 7 },
  billName: { color: g.text, fontSize: 13, fontWeight: '500' },
  billAmount: { color: g.text, fontSize: 13, fontWeight: '500', marginLeft: 'auto' },
  saved: { backgroundColor: '#E6EEFF', borderRadius: 5, color: g.blue, fontSize: 11, fontWeight: '600', overflow: 'hidden', paddingHorizontal: 6, paddingVertical: 2 },
  free: { color: g.blue, fontWeight: '700' },
  struck: { color: g.muted, textDecorationLine: 'line-through' },
  total: { color: g.text, fontSize: 14.5, fontWeight: '800' },

  footer: { backgroundColor: g.white, borderTopLeftRadius: 16, borderTopRightRadius: 16, boxShadow: '0px -2px 12px #00000014' },
  problem: { backgroundColor: g.dangerTint, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingHorizontal: 14, paddingVertical: 9 },
  to: { alignItems: 'center', borderBottomColor: g.line, borderBottomWidth: 1, flexDirection: 'row', gap: 10, minHeight: 56, paddingHorizontal: 12, paddingVertical: 9 },
  toName: { color: g.text, fontSize: 14, fontWeight: '700', lineHeight: 19 },
  pay: { alignItems: 'center', flexDirection: 'row', gap: 14, paddingHorizontal: 12, paddingTop: 10 },
  payTop: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  up: { transform: [{ rotate: '180deg' }] },
  ways: { gap: 8, paddingHorizontal: 12, paddingTop: 12 },
  way: { alignItems: 'center', borderColor: g.line, borderRadius: 11, borderWidth: 1, flexDirection: 'row', gap: 10, minHeight: 48, paddingHorizontal: 12 },
  wayOn: { backgroundColor: g.tint, borderColor: g.green },
  wayName: { color: g.text, flex: 1, fontSize: 14, fontWeight: '700' },
  payUsing: { color: g.sub, fontSize: 10.5, fontWeight: '600', letterSpacing: 0.4, lineHeight: 15 },
  payName: { color: g.text, fontSize: 13, fontWeight: '700', lineHeight: 18 },
  place: { alignItems: 'center', backgroundColor: g.green, borderRadius: 11, flex: 1, flexDirection: 'row', height: 54, paddingHorizontal: 14 },
  placeOff: { backgroundColor: '#A9B3A6' },
  placeOnly: { justifyContent: 'center' },
  placeAmount: { color: g.white, fontSize: 15, fontWeight: '800', lineHeight: 20 },
  placeTotal: { color: g.white, fontSize: 10.5, fontWeight: '500', lineHeight: 14 },
  placeEnd: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 4, justifyContent: 'flex-end' },
  placeText: { color: g.white, fontSize: 16, fontWeight: '700' },
  placeMark: { transform: [{ rotate: '-90deg' }] },

  empty: { alignItems: 'center', backgroundColor: g.white, flex: 1, justifyContent: 'center', padding: 24 },
  emptyPicture: { aspectRatio: 760 / 420, height: undefined, width: '78%' },
  emptyTitle: { color: g.text, fontSize: 18, fontWeight: '800', marginTop: 20 },
  emptyText: { marginTop: 4, textAlign: 'center' },
  emptyButton: { alignSelf: 'stretch', marginTop: 24 },
})
