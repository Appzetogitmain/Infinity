import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactElement } from 'react'
import { Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ApiRequestError } from '@shared/contracts/http'
import { groceryOrderSchema, quoteSchema } from '@shared/contracts/grocery'
import type { Bill, Quote } from '@shared/contracts/grocery'
import { api } from '../../api'
import { iconOf } from '../../kit/Addresses'
import type { SavedAddress } from '../../kit/addressBook'
import { rupees } from '../../kit/format'
import { messageOf } from '../../kit/useLoad'
import { Appear, Icon, Label } from '../../ui'
import { stepLine } from './model'
import type { Cart } from './model'
import { Arrow, Bone, Btn, Header, Photo, Press, SectionHead, Stepper, Tile, Words, box, g, icons, text } from './parts'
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
              <Icon size={15} source={icons.trash} tint={g.danger} />
              <Label style={styles.clearText}>Clear</Label>
            </Press>
          )
        }
        title="My Cart"
      />
      {cart ? (
        <Checkout cart={cart} />
      ) : (
        <View style={styles.empty}>
          <View style={styles.ringOuter}>
            <View style={styles.ringMiddle}>
              <View style={styles.ringInner}>
                <Icon size={44} source={icons.bag} tint={g.green} />
              </View>
            </View>
          </View>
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
function useQuote(cart: Cart, address: SavedAddress | undefined) {
  const body = useMemo(
    () => ({ lines: cart.lines.map(({ packId, quantity }) => ({ packId, quantity })), storeId: cart.storeId }),
    [cart]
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

function Checkout({ cart }: { cart: Cart }) {
  const { address, back, open, reset, setCart, setLines, user } = useGrocery()
  const { bottom } = useSafeAreaInsets()
  const [note, setNote] = useState('')
  const [placing, setPlacing] = useState(false)
  const [refused, setRefused] = useState('')
  const { body, error, isFresh, quote, refresh } = useQuote(cart, address)
  const problem = error || (isFresh ? quote?.problem : '') || ''
  const isReady = isFresh && quote !== undefined && !problem

  const place = async () => {
    if (!isReady || !address) return
    setPlacing(true)
    setRefused('')
    try {
      const order = await api('/grocery/orders', groceryOrderSchema, {
        body: {
          ...body,
          address,
          customerName: user.name,
          expectedTotalPaise: quote.bill.totalPaise,
          note: note.trim(),
          paymentMethod: 'cash',
        },
        headers: { 'Idempotency-Key': cart.orderKey },
        method: 'POST',
      })
      setCart(null)
      reset({ name: 'placed', id: order.id })
    } catch (e) {
      setRefused(messageOf(e))
      setPlacing(false)
      if (e instanceof ApiRequestError) void refresh() // a price or the stock may have changed
    }
  }

  const blocks: (ReactElement | false | undefined)[] = [
    <Press accessibilityLabel={`${cart.storeName}. Add more products`} key="store" onPress={back} style={[box.card, box.row]}>
      <Tile icon={icons.store} size={48} />
      <View style={box.fill}>
        <Label adjustsFontSizeToFit={false} style={styles.name}>
          {cart.storeName}
        </Label>
        <Label style={styles.more}>+ Add more products</Label>
      </View>
      <Arrow to="right" />
    </Press>,

    ...cart.lines.map((line) => (
      <View key={line.packId} style={[box.card, styles.line]}>
        <Photo icon={icons.basket} style={styles.photo} uri={line.image} />
        <View style={styles.lineBody}>
          <Label adjustsFontSizeToFit={false} numberOfLines={2} style={styles.name}>
            {line.name}
          </Label>
          <Label style={text.small}>
            {line.packLabel} · {rupees(line.pricePaise)} each
          </Label>
          <View style={[box.between, styles.lineEnd]}>
            <Label style={styles.linePrice}>{rupees(line.pricePaise * line.quantity)}</Label>
            <Stepper name={line.name} onStep={(by) => setLines((now) => stepLine(now, line.packId, by))} quantity={line.quantity} />
          </View>
        </View>
      </View>
    )),

    <View key="address" style={styles.section}>
      <SectionHead icon={icons.pin} title="Deliver to" />
      <Press onPress={() => open({ name: 'addresses' })} style={[box.card, box.row]}>
        <Tile icon={address ? iconOf(address.label) : icons.pin} />
        <View style={box.fill}>
          <Label style={styles.name}>{address ? address.label || 'Address' : 'Where should we deliver?'}</Label>
          <Words style={text.small}>
            {address ? `${address.line}, ${address.city} ${address.pincode}` : 'Add an address to see the bill.'}
          </Words>
        </View>
        <Label style={styles.link}>{address ? 'Change' : 'Add'}</Label>
      </Press>
    </View>,

    <View key="note" style={styles.section}>
      <SectionHead icon={icons.store} title="Note for the store" />
      <TextInput
        accessibilityLabel="Note for the store (optional)"
        cursorColor={g.green}
        maxFontSizeMultiplier={1.2}
        maxLength={300}
        onChangeText={setNote}
        placeholder="Ripe bananas, please... (optional)"
        placeholderTextColor={g.muted}
        style={styles.note}
        value={note}
      />
    </View>,

    <View key="pay" style={styles.section}>
      <SectionHead icon={icons.wallet} title="Payment method" />
      <View style={[box.card, styles.chosen, box.row]}>
        <Tile icon={icons.wallet} />
        <View style={box.fill}>
          <Label style={styles.name}>Cash on delivery</Label>
          <Words style={text.small}>Pay the delivery partner. Online payment is not available yet.</Words>
        </View>
        <View style={styles.tick}>
          <Icon size={14} source={icons.check} tint={g.white} />
        </View>
      </View>
    </View>,

    address && (quote || !error) && (
      <View key="bill" style={styles.section}>
        <SectionHead icon={icons.receipt} title="Bill Summary" />
        {quote ? <BillCard bill={quote.bill} isOld={!isFresh || Boolean(error)} /> : <Bone height={150} radius={22} />}
      </View>
    ),
  ]
  const shownProblem = problem || refused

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
      <View style={[styles.footer, { paddingBottom: bottom + 12 }]}>
        {shownProblem !== '' && (
          <View accessibilityLiveRegion="polite">
            <Words style={text.error}>{shownProblem}</Words>
          </View>
        )}
        {address ? (
          <Btn
            busy={placing || (!isFresh && !error)}
            disabled={!isReady}
            label={quote ? `Place order • ${rupees(quote.bill.totalPaise)}` : 'Place order'}
            onPress={() => void place()}
          />
        ) : (
          <Btn label="Add delivery address" onPress={() => open({ name: 'addresses' })} />
        )}
      </View>
    </>
  )
}

/** Every line of the bill, in the order it adds up. */
export function BillCard({ bill, isOld = false, total = 'To Pay' }: { bill: Bill; isOld?: boolean; total?: string }) {
  const lines: [name: string, paise: number][] = [
    ['Item Total', bill.itemsPaise],
    ['Taxes', bill.gstPaise],
    ['Delivery Fee', bill.deliveryPaise],
    ['Platform Fee', bill.platformFeePaise + bill.platformFeeGstPaise],
    ['Round off', bill.roundOffPaise],
  ]
  return (
    <View style={[box.card, styles.bill, isOld && styles.old]}>
      {bill.savedPaise > 0 && (
        <View style={styles.saving}>
          <Icon size={16} source={icons.percent} tint={g.dark} />
          <Label style={styles.savingText}>You are saving {rupees(bill.savedPaise)} on this order</Label>
        </View>
      )}
      <View style={styles.billRows}>
        {lines
          .filter(([, paise]) => paise !== 0)
          .map(([name, paise]) => (
            <View key={name} style={box.between}>
              <Words>{name}</Words>
              <Words style={styles.billAmount}>{rupees(paise)}</Words>
            </View>
          ))}
        {bill.waivedDeliveryPaise > 0 && (
          <View style={box.between}>
            <Words>Delivery Fee</Words>
            <Words style={styles.free}>
              FREE <Words style={styles.struck}>{rupees(bill.waivedDeliveryPaise)}</Words>
            </Words>
          </View>
        )}
        <View style={[box.between, styles.total]}>
          <Label style={styles.totalName}>{total}</Label>
          <Label style={styles.totalAmount}>{rupees(bill.totalPaise)}</Label>
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  content: { gap: 14, padding: 16, paddingBottom: 28, paddingTop: 4 },
  section: { gap: 2 },
  name: { color: g.text, fontSize: 15, fontWeight: '600', lineHeight: 19 },
  more: { color: g.dark, fontSize: 12.5, fontWeight: '600' },
  link: { color: g.dark, fontSize: 13, fontWeight: '700' },

  clear: {
    alignItems: 'center',
    backgroundColor: g.white,
    borderRadius: 22,
    boxShadow: '0px 4px 10px #0000000F',
    flexDirection: 'row',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 16,
  },
  clearText: { color: g.danger, fontSize: 13, fontWeight: '700' },

  line: { flexDirection: 'row', gap: 14, padding: 12 },
  photo: { backgroundColor: g.lineLight, borderRadius: 16, height: 112, width: 96 },
  lineBody: { flex: 1, gap: 2 },
  lineEnd: { marginTop: 'auto' },
  linePrice: { color: g.text, fontSize: 18, fontWeight: '700' },

  note: {
    backgroundColor: g.white,
    borderColor: g.line,
    borderRadius: 16,
    borderWidth: 1,
    color: g.text,
    fontSize: 14,
    minHeight: 50,
    paddingHorizontal: 14,
  },
  chosen: { backgroundColor: g.tint, borderColor: g.green },
  tick: { alignItems: 'center', backgroundColor: g.green, borderRadius: 11, height: 22, justifyContent: 'center', width: 22 },

  bill: { gap: 0, overflow: 'hidden', padding: 0 },
  old: { opacity: 0.5 },
  saving: { alignItems: 'center', backgroundColor: g.tint, flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  savingText: { color: g.dark, flex: 1, fontSize: 13, fontWeight: '600' },
  billRows: { gap: 8, padding: 16 },
  billAmount: { color: g.text, fontWeight: '500' },
  free: { color: g.green, fontWeight: '700' },
  struck: { color: g.muted, fontWeight: '400', textDecorationLine: 'line-through' },
  total: { borderTopColor: g.line, borderTopWidth: 1, marginTop: 2, paddingTop: 12 },
  totalName: { color: g.text, fontSize: 14, fontWeight: '600' },
  totalAmount: { color: g.green, fontSize: 20, fontWeight: '700' },

  footer: { backgroundColor: g.white, borderTopColor: g.line, borderTopWidth: 1, gap: 8, paddingHorizontal: 16, paddingTop: 12 },

  empty: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: 24 },
  ringOuter: { alignItems: 'center', borderColor: g.line, borderRadius: 84, borderWidth: 1, height: 168, justifyContent: 'center', width: 168 },
  ringMiddle: {
    alignItems: 'center',
    backgroundColor: g.white,
    borderColor: g.line,
    borderRadius: 70,
    borderWidth: 1,
    height: 140,
    justifyContent: 'center',
    width: 140,
  },
  ringInner: { alignItems: 'center', backgroundColor: g.tint, borderRadius: 56, height: 112, justifyContent: 'center', width: 112 },
  emptyTitle: { color: g.text, fontSize: 18, fontWeight: '600', marginTop: 20 },
  emptyText: { fontSize: 12, marginTop: 4, textAlign: 'center' },
  emptyButton: { alignSelf: 'stretch', marginTop: 20 },
})
