import { useCallback, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { b2bAddressSchema, b2bBillSchema, b2bOrderSchema, unitPriceOf } from '@shared/contracts/b2b'
import type { B2bConfig, B2bPaymentMethod } from '@shared/contracts/b2b'
import { api } from '../../api'
import { newId, rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { BuyerGate } from './Business'
import { bySupplier, quantityProblem } from './model'
import type { CartLine } from './model'
import { AddressFields, Bill, Btn, DealNote, Failed, Field, Footer, Header, Icon, Label, Line, Loading, Notice, Option, Photo, Press, Words, box, color, count, emptyAddress, icons, problemsOf, showAddress, text, useAction } from './parts'
import type { AddressForm } from './parts'
import { useB2b } from './store'

export function CartPage() {
  const { back, cart, home, open } = useB2b()
  const { bottom } = useSafeAreaInsets()
  return (
    <>
      <Header onBack={back} title="Cart" />
      <ScrollView contentContainerStyle={[box.content, { paddingBottom: bottom + 24 }]} keyboardShouldPersistTaps="handled">
        {!cart.length && <Notice action={{ label: 'See products', onPress: home }} body="Products you add show here." icon={icons.bag} title="Your cart is empty" />}
        {bySupplier(cart).map(({ supplier, lines, goodsPaise }) => (
          <View key={supplier.id} style={box.card}>
            <Label style={text.strong}>{supplier.name}</Label>
            {lines.map((line) => <CartRow key={line.product.id} line={line} />)}
            <Line isTotal label="Before GST" value={rupees(goodsPaise)} />
            {supplier.deal && <DealNote deal={supplier.deal} goodsPaise={goodsPaise} />}
            <Btn disabled={lines.some(({ product, quantity }) => quantityProblem(product, quantity) !== '')} label="Make purchase order" onPress={() => open({ id: supplier.id, name: 'checkout' })} />
          </View>
        ))}
        {bySupplier(cart).length > 1 && <Words style={text.small}>Each supplier gets a purchase order of their own.</Words>}
      </ScrollView>
    </>
  )
}

function CartRow({ line: { product, quantity } }: { line: CartLine }) {
  const { setLine } = useB2b()
  const [typed, setTyped] = useState(String(quantity))
  const problem = quantityProblem(product, Number(typed))
  return (
    <View style={styles.row}>
      <Photo style={styles.photo} uri={product.images[0] ?? ''} />
      <View style={[box.fill, styles.words]}>
        <Label adjustsFontSizeToFit={false} numberOfLines={2} style={text.strong}>{product.name}</Label>
        <Label style={text.small}>{`${rupees(unitPriceOf(product, quantity))} / ${product.unit}`}</Label>
        <Field
          error={problem}
          keyboardType="number-pad"
          label={`Quantity in ${product.unit}`}
          maxLength={8}
          onChangeText={(value) => {
            const digits = value.replace(/\D/g, '')
            setTyped(digits)
            // An empty box is someone typing. Only the bin takes a product out.
            if (Number(digits) > 0) setLine(product, Number(digits))
          }}
          value={typed}
        />
      </View>
      <Press accessibilityLabel={`Remove ${product.name}`} hitSlop={10} onPress={() => setLine(product, 0)} style={styles.remove}><Icon size={14} source={icons.trash} tint="#E58A8A" /></Press>
    </View>
  )
}

/** Which way to pay, of those the admin offers. */
export function PayWays({ config, value, onChange }: { config: B2bConfig; value: B2bPaymentMethod | undefined; onChange: (way: B2bPaymentMethod) => void }) {
  if (!config.onlineEnabled && !config.bankTransferEnabled) return <Words style={text.error}>No way to pay is available now. Please try again later.</Words>
  return (
    <View accessibilityRole="radiogroup">
      {config.onlineEnabled && <Option label="Online: UPI, card, net banking or Infinity balance" on={value === 'online'} onPress={() => onChange('online')} role="radio" />}
      {config.bankTransferEnabled && <Option label="Bank transfer (NEFT or RTGS)" on={value === 'bank_transfer'} onPress={() => onChange('bank_transfer')} role="radio" />}
    </View>
  )
}
export const firstWay = (config: B2bConfig | undefined): B2bPaymentMethod | undefined => (config?.onlineEnabled ? 'online' : config?.bankTransferEnabled ? 'bank_transfer' : undefined)

export function CheckoutPage({ supplierId }: { supplierId: string }) {
  const { back, book, buyer, cart, clearSupplier, config, reset } = useB2b()
  // As it was when the page opened, so the bill does not change under it.
  const [items] = useState(() => cart.filter(({ product }) => product.supplier.id === supplierId).map(({ product, quantity }) => ({ productId: product.id, quantity })))
  const [key] = useState(newId)
  const { data: bill, error: billError, reload } = useLoad(useCallback(() => api('/b2b/cart', b2bBillSchema, { body: { items, supplierId }, method: 'POST' }), [items, supplierId]))
  const { busy, error, run } = useAction()
  const [chosen, setChosen] = useState<B2bPaymentMethod>()
  const [other, setOther] = useState<AddressForm>()
  const [problems, setProblems] = useState<Record<string, string>>({})
  const [poReference, setPoReference] = useState('')
  const [note, setNote] = useState('')
  const way = chosen ?? firstWay(config)
  // Starts with the place at the top of the first page. Its state is chosen here, because GST depends on it.
  const place = book?.address
  const here = place ? { city: place.city, line: place.line, pincode: place.pincode, stateCode: '' } : emptyAddress

  const send = async () => {
    if (!bill || !way || !buyer) return
    const checked = b2bAddressSchema.safeParse(other ?? buyer.address)
    setProblems(checked.success ? {} : problemsOf(checked.error.issues.map((issue) => ({ ...issue, path: ['address', ...issue.path] }))))
    if (!checked.success) return
    await run(async () => {
      try {
        const body = { deliverTo: checked.data, expectedTotalPaise: bill.totalPaise, items, note, paymentMethod: way, poReference, supplierId }
        const order = await api('/b2b/orders', b2bOrderSchema, { body, headers: { 'Idempotency-Key': key }, method: 'POST' })
        clearSupplier(supplierId)
        reset({ id: order.id, name: 'order' })
      } catch (e) {
        void reload() // a price may have changed
        throw e
      }
    })
  }

  const isReady = buyer?.status === 'approved'
  return (
    <>
      <Header onBack={back} title="Purchase order" />
      <ScrollView contentContainerStyle={box.content} keyboardShouldPersistTaps="handled">
        <BuyerGate />
        {!bill && (billError ? <Failed error={billError} onRetry={() => void reload()} /> : <Loading />)}
        {bill && (
          <View style={box.card}>
            {bill.lines.map((line) => (
              <View key={line.productId ?? line.name}>
                <Label adjustsFontSizeToFit={false} style={text.strong}>{line.name}</Label>
                <Line label={`${count(line.quantity)} ${line.unit} x ${rupees(line.pricePaise)}`} value={rupees(line.amountPaise)} />
              </View>
            ))}
            <Bill bill={bill} />
          </View>
        )}
        {isReady && buyer && config && (
          <>
            <View style={box.card}>
              <Label style={text.strong}>Deliver to</Label>
              <Option label={showAddress(buyer.address)} on={!other} onPress={() => setOther(undefined)} role="radio" />
              <Option label="Another address" on={!!other} onPress={() => setOther(other ?? here)} role="radio" />
              {other && <AddressFields errors={problems} onChange={setOther} value={other} />}
            </View>
            <View style={box.card}>
              <Label style={text.strong}>Payment</Label>
              <Words style={text.small}>{`You pay after the supplier accepts, within ${config.payDays} days.`}</Words>
              <PayWays config={config} onChange={setChosen} value={way} />
            </View>
            <View style={box.card}>
              <Field label="Your PO number (optional)" maxLength={40} onChangeText={setPoReference} value={poReference} />
              <Field label="Note for the supplier (optional)" maxLength={500} multiline onChangeText={setNote} value={note} />
            </View>
          </>
        )}
      </ScrollView>
      {isReady && (
        <Footer problem={error}>
          <Btn busy={busy} disabled={!bill || !way} label={bill ? `Send order, ${rupees(bill.totalPaise)}` : 'Send order'} onPress={() => void send()} />
        </Footer>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  row: { alignItems: 'flex-start', borderTopColor: color.line, borderTopWidth: 1, flexDirection: 'row', gap: 10, paddingTop: 10 },
  photo: { borderRadius: 12, height: 64, width: 64 },
  words: { gap: 4 },
  remove: { alignItems: 'center', backgroundColor: '#FEF4F4', borderRadius: 9, height: 28, justifyContent: 'center', width: 28 },
})
