import { useCallback, useDeferredValue, useState } from 'react'
import { ApiRequestError } from '@shared/contracts/http'
import { batchInputSchema, categoryNames, changeBatchSchema, offerInputSchema, ownedOfferSchema, productCategories, productSchema } from '@shared/contracts/pet-care/shop'
import type { OwnedOffer, ProductCategory, ProductDto, VariantInput } from '@shared/contracts/pet-care/shop'
import { speciesNames } from '@shared/contracts/pet-care'
import { PackagePlus, Plus, ShoppingBag } from 'lucide-react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Heading, Input, Link, Loading, Page, Row, SearchBox, Sheet, Strong, Tag, Text, Thumb, Toggle, useSay } from '../../ui'
import { useBusy, useLoad } from '../../useLoad'
import { useSend } from './Bookings'
import type { SheetProps } from './Bookings'
import { dayInForm, inForm, maskDate, rupees, showDay, toDay, toPaise, today } from './model'
import { whyOf } from './why'

const showGrams = (grams: number) => (grams < 1000 ? `${grams} g` : `${grams / 1000} kg`)
/** "3 kg · neck 30 to 40 cm": what a size or colour is made for. */
export const variantLine = ({ netGrams, neckMm, petGrams, lengthCm, barcode }: VariantInput) =>
  [
    netGrams && `${showGrams(netGrams)} in the pack`, neckMm && `neck ${neckMm.min / 10} to ${neckMm.max / 10} cm`, lengthCm && `length ${lengthCm.min} to ${lengthCm.max} cm`,
    petGrams && `pet of ${showGrams(petGrams.min)} to ${showGrams(petGrams.max)}`, barcode && `barcode ${barcode}`,
  ].filter(Boolean).join(' · ')

/* ---------- My offers ---------- */

export function Offers({ offers, error, onOpen, onAdd, onRetry }: { offers: OwnedOffer[] | undefined; error: string | undefined; onOpen: (id: string) => void; onAdd: () => void; onRetry: () => void }) {
  if (!offers) return error ? <Failed error={error} onRetry={onRetry} /> : <Loading />
  return (
    <>
      <Heading>What you sell</Heading>
      <Button icon={Plus} label="Add a product" onPress={onAdd} />
      {error ? <Text tone="danger">{error}</Text> : null}
      {offers.length === 0 && <Empty icon={ShoppingBag}>Add your first product: choose it from our list, then write your price and stock.</Empty>}
      {offers.map((offer) => (
        <Box alert={offer.batches.some(({ isStopped }) => isStopped)} key={offer.id} onPress={() => onOpen(offer.id)}>
          <Row>
            <Fill>
              <Strong>{offer.product.name}</Strong>
              <Text>{offer.variant.name}</Text>
            </Fill>
            <Strong>{rupees(offer.pricePaise)}</Strong>
          </Row>
          <Text size="caption" tone="muted">{offer.product.brand} · {categoryNames[offer.product.category]}</Text>
          <Text size="caption" tone={offer.available ? 'muted' : 'danger'}>{offer.available ? `${offer.available} to sell` : 'Nothing to sell now'}</Text>
          <OfferTags offer={offer} />
        </Box>
      ))}
    </>
  )
}

function OfferTags({ offer: { isActive, product, batches } }: { offer: OwnedOffer }) {
  const inStock = batches.filter(({ stock }) => stock > 0)
  return (
    <>
      {!isActive && <Tag label="Switched off" />}
      {product.status === 'pending' && <Tag label="Our team checks this product" tone="warning" />}
      {product.status === 'rejected' && <Tag label="Not approved" tone="danger" />}
      {batches.some(({ isStopped }) => isStopped) && <Tag label="A batch was stopped" tone="danger" />}
      {inStock.some(({ isExpiring, isStopped }) => isExpiring && !isStopped) && <Tag label="A batch ends soon" tone="warning" />}
    </>
  )
}

type Batch = OwnedOffer['batches'][number]
/** The price, the switch and the batches of one offer. */
export function OfferPage({ path, id, offers, error, onBack, onChanged }: { path: string; id: string; offers: OwnedOffer[] | undefined; error: string | undefined; onBack: () => void; onChanged: () => Promise<unknown> }) {
  const [open, setOpen] = useState<Batch | 'new' | 'price'>()
  const [busy, run] = useBusy()
  const say = useSay()
  const close = useCallback(() => setOpen(undefined), [])
  const offer = offers?.find((one) => one.id === id)
  if (!offer) {
    return (
      <Page onBack={onBack} title="Product">
        {error ? <Failed error={error} onRetry={() => void onChanged()} /> : offers ? <Empty icon={ShoppingBag}>This product is no longer in your list.</Empty> : <Loading />}
      </Page>
    )
  }
  const { product, variant } = offer
  const isFood = product.kind === 'food'
  const save = async (body: object) => {
    await api(`${path}/shop/offers`, ownedOfferSchema, { body: { isActive: offer.isActive, pricePaise: offer.pricePaise, variantId: variant.id, ...body }, method: 'PUT' })
    await onChanged()
  }
  // The newest one, so that the form knows the stock after a reload.
  const opened = typeof open === 'object' ? (offer.batches.find((one) => one.id === open.id) ?? open) : undefined
  const batches = [...offer.batches].sort((a, b) => (a.expiresOn ?? '').localeCompare(b.expiresOn ?? ''))
  return (
    <Page
      onBack={onBack}
      onRefresh={onChanged}
      overlay={
        open === 'price' ? <PriceSheet onClose={close} onSend={save} pricePaise={offer.pricePaise} />
        : open ? (
          <BatchSheet batch={opened} isFood={isFood} onClose={close} onSend={async (body) => {
            try {
              await api(opened ? `${path}/shop/batches/${opened.id}` : `${path}/shop/offers/${id}/batches`, ownedOfferSchema, { body, method: opened ? 'PUT' : 'POST' })
            } catch (e) {
              if (e instanceof ApiRequestError && e.code === 'STOCK_CHANGED') await onChanged()
              throw e
            }
            await onChanged()
          }} />
        ) : undefined
      }
      title={product.name}
    >
      <Box>
        <Row>
          <Fill><Strong>{variant.name}</Strong><Text size="caption" tone="muted">{product.brand} · {categoryNames[product.category]}</Text></Fill>
          <Thumb icon={ShoppingBag} image={variant.image && photoUrl(variant.image)} size={48} />
        </Row>
        {variantLine(variant) !== '' && <Text size="caption" tone="muted">{variantLine(variant)}</Text>}
        {product.status === 'pending' && <Text>Our team looks at this product. Customers see it once it is approved. You can already write your stock.</Text>}
        {product.status === 'rejected' && <Text tone="danger">Our team did not approve this product. {product.rejectionReason}</Text>}
        <Row>
          <Fill><Text tone="muted">Your price</Text><Strong>{rupees(offer.pricePaise)}</Strong></Fill>
          <Link label="Change" onPress={() => setOpen('price')} />
        </Row>
        <Row>
          <Fill><Strong>Customers can buy it</Strong><Text size="caption" tone="muted">Orders you already have stay as they are.</Text></Fill>
          <Toggle disabled={busy} label="Customers can buy it" onChange={(isActive) => void run(() => save({ isActive }).catch((e: unknown) => say(whyOf(e))))} value={offer.isActive} />
        </Row>
      </Box>
      <Heading>Stock</Heading>
      <Text tone={offer.available ? 'muted' : 'danger'}>Customers can buy {offer.available} now.{isFood ? ' The batch that ends first is sold first. A batch that ends too soon is not sold.' : ''}</Text>
      {batches.length === 0 && <Empty icon={PackagePlus}>Add the first batch. Without one, nobody can buy it.</Empty>}
      {batches.map((batch) => (
        <Box alert={batch.isStopped} key={batch.id} onPress={() => setOpen(batch)}>
          <Row>
            <Fill><Strong>Batch {batch.code}</Strong></Fill>
            <Text>{batch.stock} left</Text>
          </Row>
          {batch.expiresOn && <Text size="caption" tone={batch.expiresOn < today() ? 'danger' : 'muted'}>{batch.expiresOn < today() ? 'Ended on' : 'Good until'} {showDay(batch.expiresOn)}</Text>}
          {batch.isExpiring && !batch.isStopped && <Tag label="Ends soon" tone="warning" />}
          {batch.isStopped && <><Tag label="Stopped" tone="danger" /><Text size="caption" tone="danger">Our team stopped this batch after a report. Take it off the shelf and do not send it.</Text></>}
        </Box>
      ))}
      <Button icon={Plus} label="Add a batch" onPress={() => setOpen('new')} />
    </Page>
  )
}

const PRICE = 'Enter a price in rupees, such as 450.'
/** The same rule for the page of a new product. */
const priceOf = (typed: string) => {
  const pricePaise = toPaise(typed)
  return pricePaise !== undefined && offerInputSchema.shape.pricePaise.safeParse(pricePaise).success ? pricePaise : undefined
}
function PriceSheet({ pricePaise, onClose, onSend }: SheetProps & { pricePaise: number }) {
  const [price, setPrice] = useState(inForm(pricePaise))
  const { busy, problem, send } = useSend(onSend, onClose)
  const next = priceOf(price)
  return (
    <Sheet onClose={onClose} title="Your price">
      <Input keyboardType="decimal-pad" label="Price (₹)" maxLength={8} onChangeText={setPrice} value={price} />
      {problem('pricePaise', 'all')}
      <Text size="caption" tone="muted">With all taxes, without the delivery. Orders you already have keep their price.</Text>
      <Button busy={busy} label="Save" onPress={() => send({ pricePaise: next }, next === undefined ? { pricePaise: PRICE } : {})} />
    </Sheet>
  )
}

const stockOf = (typed: string) => (/^\d{1,6}$/.test(typed.trim()) && Number(typed) <= 100_000 ? Number(typed) : undefined)
function BatchSheet({ batch, isFood, onClose, onSend }: SheetProps & { batch: Batch | undefined; isFood: boolean }) {
  const [code, setCode] = useState(batch?.code ?? '')
  const [ends, setEnds] = useState(dayInForm(batch?.expiresOn ?? null))
  const [stock, setStock] = useState(batch ? String(batch.stock) : '')
  const { busy, problem, send } = useSend((body) => onSend(batch ? changeBatchSchema.parse({ ...body, seenStock: batch.stock }) : batchInputSchema.parse(body)), onClose)
  const expiresOn = toDay(ends)
  return (
    <Sheet onClose={onClose} title={batch ? `Batch ${batch.code}` : 'New batch'}>
      <Input autoCapitalize="characters" autoCorrect={false} editable={!batch?.isStopped} label={isFood ? 'Batch number on the pack' : 'Batch or delivery number'} maxLength={60} onChangeText={setCode} value={code} />
      {problem('code')}
      {isFood && <Input editable={!batch?.isStopped} keyboardType="number-pad" label="Good until, as on the pack" maxLength={10} onChangeText={(next) => setEnds(maskDate(next))} placeholder="DD/MM/YYYY" value={ends} />}
      {problem('expiresOn')}
      <Input keyboardType="number-pad" label="How many you have" maxLength={6} onChangeText={setStock} value={stock} />
      {problem('stock', 'all')}
      <Text size="caption" tone="muted">Our team needs the batch when a pet gets ill, so write it exactly. Once pieces were sold, only the stock can be changed.</Text>
      <Button busy={busy} label="Save" onPress={() => send({ code, expiresOn: isFood ? expiresOn : null, stock: stockOf(stock) }, {
        ...(code.trim() ? {} : { code: 'Enter the batch.' }),
        ...(!isFood ? {} : !expiresOn ? { expiresOn: 'Write the day as day/month/year.' } : !batch && expiresOn < today() ? { expiresOn: 'This day has passed.' } : {}),
        ...(stockOf(stock) === undefined ? { stock: 'Enter a number up to 100000. 0 if there are none.' } : {}),
      })} />
    </Sheet>
  )
}

/* ---------- Adding from the shared list ---------- */

const productsSchema = z.array(productSchema)
const categoryOptions = [['all', 'All'], ...productCategories.map((one) => [one, categoryNames[one]] as const)] as const

/** The list all sellers share, so that a product has one page with all prices. */
export function CataloguePage({ path, onBack, onOpen, onSuggest }: { path: string; onBack: () => void; onOpen: (product: ProductDto) => void; onSuggest: (category?: ProductCategory) => void }) {
  const [typed, setTyped] = useState('')
  const [category, setCategory] = useState<ProductCategory>()
  const search = useDeferredValue(typed.trim().slice(0, 60))
  const load = useCallback(() => api(`${path}/shop/catalogue?search=${encodeURIComponent(search)}${category ? `&category=${category}` : ''}`, productsSchema), [category, path, search])
  const { data, error, isLoading, reload } = useLoad(load)
  return (
    <Page onBack={onBack} tail={<SearchBox label="Name, brand or barcode" onChange={setTyped} value={typed} />} title="Add a product">
      <Choices inBar label="Category" onPress={(next) => setCategory(next === 'all' ? undefined : next)} options={categoryOptions} value={category ?? 'all'} />
      {isLoading ? <Loading /> : error ? <Failed error={error} onRetry={() => void reload()} /> : (
        <>
          {data?.length === 0 && <Empty icon={ShoppingBag}>We do not have this product yet. Tell us about it below.</Empty>}
          {data?.map((product) => (
            <Box key={product.id} onPress={() => onOpen(product)}>
              <Row>
                <Thumb icon={ShoppingBag} image={product.images[0] ? photoUrl(product.images[0]) : ''} size={48} />
                <Fill>
                  <Strong>{product.name}</Strong>
                  <Text size="caption" tone="muted">{product.brand} · {categoryNames[product.category]}</Text>
                  <Text size="caption" tone="muted">{product.variants.map(({ name }) => name).join(', ')}</Text>
                </Fill>
              </Row>
              {product.status === 'pending' && <Tag label="Our team checks this product" tone="warning" />}
            </Box>
          ))}
        </>
      )}
      <Box>
        <Strong>Not in the list?</Strong>
        <Text tone="muted">Tell us about the product. Our team checks it, and then customers can see it.</Text>
        <Button icon={PackagePlus} label="Suggest a new product" onPress={() => onSuggest(category)} tone="soft" />
      </Box>
    </Page>
  )
}

/** Puts a price on one size or colour. Each of them has its own price and stock. */
export function ProductPage({ path, product, offers, onBack, onOffer, onChanged }: { path: string; product: ProductDto; offers: OwnedOffer[]; onBack: () => void; onOffer: (id: string) => void; onChanged: () => Promise<unknown> }) {
  const [prices, setPrices] = useState<Record<string, string>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState('')
  const [busy, run] = useBusy()
  const add = (variantId: string) =>
    run(async () => {
      const pricePaise = priceOf(prices[variantId] ?? '')
      if (pricePaise === undefined) return setErrors({ [variantId]: PRICE })
      setErrors({})
      setSaving(variantId)
      try {
        const { id } = await api(`${path}/shop/offers`, ownedOfferSchema, { body: { isActive: true, pricePaise, variantId }, method: 'PUT' })
        await onChanged()
        onOffer(id)
      } catch (e) {
        setErrors({ [variantId]: whyOf(e) })
      }
      setSaving('')
    })
  return (
    <Page onBack={onBack} title={product.name}>
      <Box>
        <Strong>{product.brand}</Strong>
        <Text size="caption" tone="muted">{categoryNames[product.category]} · {product.species.map((one) => speciesNames[one]).join(', ')}</Text>
        {product.about ? <Text>{product.about}</Text> : null}
        {product.ingredients ? <Text size="caption" tone="muted">Ingredients: {product.ingredients}</Text> : null}
        {product.status === 'pending' && <Text>Our team looks at this product. You can already write your price and stock.</Text>}
      </Box>
      <Text tone="muted">Compare it with the pack in your hand. If something is different, it is another product.</Text>
      <Heading>What do you sell of it?</Heading>
      {product.variants.map((variant) => {
        const mine = offers.find((offer) => offer.variant.id === variant.id)
        return (
          <Box key={variant.id}>
            <Row><Fill><Strong>{variant.name}</Strong></Fill>{mine && <Tag label="You sell it" tone="success" />}</Row>
            {variantLine(variant) !== '' && <Text size="caption" tone="muted">{variantLine(variant)}</Text>}
            {mine ? <Button label={`${rupees(mine.pricePaise)}, ${mine.available} to sell`} onPress={() => onOffer(mine.id)} tone="soft" /> : (
              <>
                <Input error={errors[variant.id]} keyboardType="decimal-pad" label={`Your price for ${variant.name} (₹)`} maxLength={8} onChangeText={(next) => {
                  setPrices((now) => ({ ...now, [variant.id]: next }))
                  setErrors({})
                }} value={prices[variant.id] ?? ''} />
                <Button busy={saving === variant.id} disabled={busy} label="Sell it, then add the stock" onPress={() => void add(variant.id)} tone="soft" />
              </>
            )}
          </Box>
        )
      })}
    </Page>
  )
}
