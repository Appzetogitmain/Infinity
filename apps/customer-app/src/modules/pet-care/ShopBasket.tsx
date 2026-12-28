import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import type { Address } from '@shared/contracts/addresses'
import { ApiRequestError } from '@shared/contracts/http'
import type { PetDto } from '@shared/contracts/pet-care'
import { MAX_QUANTITY, buyProductsSchema, shopOrderSchema, shopQuoteSchema } from '@shared/contracts/pet-care/shop'
import type { OfferDto, ShopQuote } from '@shared/contracts/pet-care/shop'
import { api } from '../../api'
import type { User } from '../../auth'
import { newId, rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { Expiry, NoteCard, Warnings, dayWords, variantWords } from './ShopParts'
import type { Basket, BasketLine } from './ShopParts'
import { Body, Btn, Check, Failed, Footer, Header, IconButton, Line, Loading, Notice, Photo, TextLink, Words, box, icons, k, text } from './parts'
import { explained, whyOf } from './why'

type Props = {
  user: User
  address: Address | undefined
  onAddress: () => void
  onBack: () => void
  onBasket: (basket: Basket | undefined) => void
  /** Asks first, then begins a basket with only this. */
  onOnly: (basket: Basket) => void
  onOrdered: (id: string) => Promise<void>
}

export function BasketPage({ basket, pet, ...props }: Props & { basket: Basket | undefined; pet: PetDto | undefined }) {
  if (basket?.lines.length && pet) return <Filled {...props} basket={basket} pet={pet} />
  return (
    <>
      <Header onBack={props.onBack} title="Basket" />
      <Body><Notice action={{ label: 'Look in the shop', onPress: props.onBack }} body="Choose something in the shop, and it shows here." icon={icons.bag} title="Your basket is empty" /></Body>
    </>
  )
}

/** The price and the stock always come from the server. Nothing is replaced without asking. */
function Filled({ basket, pet, user, address, onAddress, onBack, onBasket, onOnly, onOrdered }: Props & { basket: Basket; pet: PetDto }) {
  const items = JSON.stringify(basket.lines.map(({ offerId, quantity }) => ({ offerId, quantity })))
  const load = useCallback(() => explained(api('/pet-care/shop/quote', shopQuoteSchema, { body: { items: JSON.parse(items) as object, petId: pet.id }, method: 'POST' })), [items, pet])
  const { data: quote, error, isLoading, reload } = useLoad(load)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  // The same order sent again after a bad network keeps its key, so it is made once. A changed basket is another order.
  const [sent, setSent] = useState({ key: '', of: '' })

  const change = (offerId: string, to: (line: BasketLine) => BasketLine | undefined) => {
    setProblem('')
    onBasket({ ...basket, lines: basket.lines.flatMap((line) => (line.offerId === offerId ? (to(line) ?? []) : line)) })
  }
  const lineOf = (offerId: string) => basket.lines.find((line) => line.offerId === offerId)
  const risky = quote?.lines.filter(({ warnings }) => warnings.some(({ kind }) => kind === 'allergy')) ?? []
  const isWarningRead = risky.length > 0 && risky.every(({ offerId }) => lineOf(offerId)?.isRead)
  const needsNote = quote ? quote.needsVetNote && !quote.vetNote : false

  const order = async () => {
    if (!quote) return
    if (!address) return setProblem('Add the address for the delivery.')
    const checked = buyProductsSchema.safeParse({
      address, expectedTotalPaise: quote.totalPaise, isWarningRead, items: JSON.parse(items) as unknown, petId: pet.id, vetNoteId: quote.needsVetNote ? (quote.vetNote?.id ?? null) : null,
    })
    if (!checked.success) return setProblem(checked.error.issues[0]?.path[0] === 'address' ? 'Please check the address. Something is missing in it.' : (checked.error.issues[0]?.message ?? 'Please check your basket.'))
    const of = JSON.stringify(checked.data)
    const key = sent.of === of ? sent.key : newId()
    setSent({ key, of })
    setBusy(true)
    setProblem('')
    try {
      const { id } = await api('/pet-care/shop/orders', shopOrderSchema, { body: checked.data, headers: { 'Idempotency-Key': key }, method: 'POST' })
      await onOrdered(id)
    } catch (e) {
      setProblem(whyOf(e))
      if (e instanceof ApiRequestError) {
        setSent({ key: '', of: '' })
        await reload()
      }
      setBusy(false)
    }
  }

  if (!quote) {
    return (
      <>
        <Header onBack={onBack} title="Basket" />
        {!error || isLoading ? <Loading /> : (
          <Body>
            <Failed error={error} onRetry={() => void reload()} />
            {basket.lines.map((line) => (
              <View key={line.offerId} style={[box.card, box.between]}>
                <Words style={[text.strong, box.fill]}>{line.quantity} × {line.name}</Words>
                <TextLink label="Remove" onPress={() => change(line.offerId, () => undefined)} tint={k.danger} />
              </View>
            ))}
          </Body>
        )}
      </>
    )
  }
  return (
    <>
      <Header onBack={onBack} title="Basket" />
      <Body hasFooter>
        <Words>For {pet.name}, from {quote.seller.name}. It comes in about {dayWords(quote.seller.deliveryDays)}.</Words>
        {quote.lines.map((line) => {
          const mine = lineOf(line.offerId)
          return mine && (
            <QuoteLine
              isOnly={basket.lines.length === 1}
              key={line.offerId}
              line={line}
              onQuantity={(quantity) => change(line.offerId, (now) => (quantity > 0 ? { ...now, quantity: Math.min(MAX_QUANTITY, quantity) } : undefined))}
              onSwitch={(offer) => {
                const next: Basket = { ...basket, lines: [{ ...mine, offerId: offer.id, quantity: Math.min(mine.quantity, offer.available) }], seller: { id: offer.seller.id, name: offer.seller.name } }
                if (basket.lines.length === 1) onBasket(next)
                else onOnly(next)
              }}
              quantity={mine.quantity}
            />
          )
        })}
        {risky.length > 0 && (
          <Check label="I read the allergy warning and still want to buy it" on={isWarningRead} onChange={(isRead) => onBasket({ ...basket, lines: basket.lines.map((line) => (risky.some(({ offerId }) => offerId === line.offerId) ? { ...line, isRead } : line)) })} />
        )}
        {quote.needsVetNote && <NoteCard note={quote.vetNote} onSaved={reload} pet={pet} user={user} />}
        <View style={[box.card, box.row]}>
          <View style={box.fill}>
            <Words style={text.strong}>{address ? address.label || 'Address' : 'No address yet'}</Words>
            <Words>{address ? [address.line, address.landmark, `${address.city} ${address.pincode}`].filter(Boolean).join(', ') : 'Where should it be delivered?'}</Words>
          </View>
          <TextLink label={address ? 'Change' : 'Add'} onPress={onAddress} />
        </View>
        <View style={box.card}>
          <Line name="Products" value={rupees(quote.itemsPaise)} />
          <Line name="Delivery" value={quote.deliveryPaise ? rupees(quote.deliveryPaise) : 'Free'} />
          <Line name="Total" strong value={rupees(quote.totalPaise)} />
          <Words style={text.small}>You pay online. You can cancel for free until the seller sends it.</Words>
        </View>
      </Body>
      <Footer problem={problem || (isLoading ? '' : (error ?? ''))}>
        <Btn busy={busy} disabled={isLoading || !quote.canOrder || needsNote || (risky.length > 0 && !isWarningRead)} label={needsNote ? "Add the vet's note first" : `Order · ${rupees(quote.totalPaise)}`} onPress={() => void order()} />
      </Footer>
    </>
  )
}

function QuoteLine({ line, quantity, isOnly, onQuantity, onSwitch }: { line: ShopQuote['lines'][number]; quantity: number; isOnly: boolean; onQuantity: (quantity: number) => void; onSwitch: (offer: OfferDto) => void }) {
  const { other } = line
  const isShort = line.available < quantity
  return (
    <View style={[box.card, isShort && { borderColor: k.danger }]}>
      <View style={box.row}>
        <Photo icon={icons.bag} style={styles.photo} uri={line.image} />
        <View style={styles.words}>
          <Words style={text.strong}>{line.name}</Words>
          <Words>{line.variant}</Words>
          <Words style={text.strong}>{rupees(line.pricePaise)}{quantity > 1 ? ` · together ${rupees(line.pricePaise * quantity)}` : ''}</Words>
        </View>
      </View>
      <View style={box.between}>
        <View style={box.row}>
          <IconButton icon={icons.minus} label={`One less ${line.name}`} onPress={() => onQuantity(quantity - 1)} />
          <Words style={styles.count}>{quantity}</Words>
          <IconButton icon={icons.plus} label={`One more ${line.name}`} onPress={() => onQuantity(quantity + 1)} tint={quantity >= MAX_QUANTITY ? k.muted : k.text} />
        </View>
        <TextLink label="Remove" onPress={() => onQuantity(0)} tint={k.danger} />
      </View>
      {isShort && (
        <>
          <Words style={text.error}>{line.available > 0 ? `This seller has only ${line.available} left.` : 'This seller has none left.'}</Words>
          {line.available > 0 && <Btn label={`Take ${line.available}`} onPress={() => onQuantity(line.available)} tone="plain" />}
          {other && other.available > 0 && (
            <>
              <Words style={text.strong}>{other.seller.name} has {variantWords(line.name, line.variant)} for {rupees(other.pricePaise)} each</Words>
              <Words>{other.deliveryPaise ? `${rupees(other.deliveryPaise)} delivery` : 'Free delivery'}, in about {dayWords(other.deliveryDays)}.{other.available < quantity ? ` It has ${other.available}.` : ''}{isOnly ? '' : ' An order has one seller, so your other products would leave this basket.'}</Words>
              <Expiry expiresOn={other.expiresOn} />
              <Btn label={isOnly ? 'Buy it there' : 'Buy only this there'} onPress={() => onSwitch(other)} />
            </>
          )}
        </>
      )}
      <Warnings warnings={line.warnings} />
    </View>
  )
}

const styles = StyleSheet.create({
  count: { color: k.text, fontSize: 16, fontWeight: '700', minWidth: 24, textAlign: 'center' },
  photo: { borderRadius: 14, height: 64, width: 64 },
  words: { flex: 1, gap: 2 },
})
