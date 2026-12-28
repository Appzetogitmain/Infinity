import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { categoryNames, lifeStageNames, productPageSchema } from '@shared/contracts/pet-care/shop'
import type { OfferDto, ProductDto, ProductPage, VariantDto } from '@shared/contracts/pet-care/shop'
import { sizeNames } from '@shared/contracts/pet-care'
import type { PetDto } from '@shared/contracts/pet-care'
import { api } from '../../api'
import type { User } from '../../auth'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { Expiry, NoteCard, Warnings, dayWords, variantWords } from './ShopParts'
import type { Basket } from './ShopParts'
import { showDay, showWeight } from './model'
import { Body, Btn, Failed, Footer, Header, Line, Loading, Photo, Photos, Pick, Press, SectionHead, Sheet, Stars, TextLink, Words, box, icons, k, text } from './parts'

type Props = { id: string; pet: PetDto | undefined; onAddPet: () => void; user: User; basket: Basket | undefined; onAdd: (basket: Basket) => void; onBasket: () => void; onPet: () => void; onBack: () => void }

/** One product with everything that matters for this pet, and all its sellers. */
export function ProductView({ id, pet, ...props }: Props) {
  // Asked again when the pet changes: a new allergy or weight changes the warnings and the suggested size.
  const load = useCallback(() => api(`/pet-care/shop/products/${id}${pet ? `?petId=${pet.id}` : ''}`, productPageSchema), [id, pet])
  const { data, error, isLoading, reload } = useLoad(load, 0, `pet-care/shop/${id}/${pet?.id ?? ''}`)
  if (!data || isLoading) return <><Header onBack={props.onBack} title="Product" />{error && !isLoading ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>
  return <Product {...props} data={data} onReload={reload} pet={pet} />
}

const unique = (list: string[]) => [...new Set(list.filter(Boolean))]
/** Size and colour are two questions only when together they name exactly one variant. */
function splitVariants(variants: readonly VariantDto[]) {
  const colours = unique(variants.map(({ colour }) => colour))
  const sizes = unique(variants.map(({ size }) => size))
  const isSplit = variants.every(({ colour, size }) => colour && size) && new Set(variants.map(({ colour, size }) => `${colour}/${size}`)).size === variants.length
  return isSplit ? { colours, sizes } : undefined
}
const range = ({ min, max }: { min: number; max: number }, show: (value: number) => string) => (min === max ? show(min) : `${show(min)} to ${show(max)}`)
/** What a size fits: "neck 30 cm to 40 cm". */
const fitsWords = ({ neckMm, petGrams, lengthCm }: VariantDto) =>
  [neckMm && `neck ${range(neckMm, (mm) => `${mm / 10} cm`)}`, lengthCm && `length ${range(lengthCm, (cm) => `${cm} cm`)}`, petGrams && `weight ${range(petGrams, showWeight)}`].filter(Boolean).join(', ')
const chewWords: Record<ProductDto['chewStrength'], string> = { '': '', light: 'For light chewers', medium: 'For medium chewers', strong: 'For strong chewers' }
const missingWords = { length: 'length', neck: 'neck size', weight: 'weight' } as const

function Product({ data, pet, user, basket, onAdd, onAddPet, onBasket, onPet, onBack, onReload }: Omit<Props, 'id'> & { data: ProductPage; onReload: () => Promise<unknown> }) {
  const { product, suggestion, missing, warnings } = data
  const { variants } = product
  const offersOf = (variantId: string) => data.offers.find((one) => one.variantId === variantId)?.offers ?? []
  const first = variants.find(({ id }) => id === suggestion?.variantId) ?? variants.find(({ id }) => offersOf(id).length) ?? variants[0]
  const [picked, setPicked] = useState<{ id: string } | { colour: string; size: string }>()
  const [offerId, setOfferId] = useState('')
  const [isAsking, setAsking] = useState(false)
  const split = splitVariants(variants)
  const variant = !picked ? first : 'id' in picked ? variants.find(({ id }) => id === picked.id) : variants.find(({ colour, size }) => colour === picked.colour && size === picked.size)
  const now = picked && !('id' in picked) ? picked : { colour: variant?.colour ?? '', size: variant?.size ?? '' }
  const offers = variant ? offersOf(variant.id) : []
  const offer = offers.find(({ id, available }) => id === offerId && available > 0) ?? offers.find(({ available }) => available > 0)
  const ends = offer?.expiresOn && offer.expiresOn < data.soonBefore ? offer.expiresOn : ''
  const allergy = warnings.filter(({ kind }) => kind === 'allergy')
  const isBlocked = pet !== undefined && data.needsVetNote && !data.vetNote
  const isInBasket = pet !== undefined && basket?.petId === pet.id && basket.lines.some((line) => line.offerId === offer?.id)
  const suggested = variants.find(({ id }) => id === suggestion?.variantId)
  const isFood = product.kind === 'food'
  const needsGuide = product.category === 'collar' || product.category === 'bed'
  const add = () => {
    if (!offer || !variant) return
    // Asked only now. Then the page shows its size and warnings before anything is bought.
    if (!pet) return onAddPet()
    setAsking(false)
    onAdd({ lines: [{ isRead: allergy.length > 0, name: variantWords(product.name, variant.name), offerId: offer.id, quantity: 1 }], petId: pet.id, seller: { id: offer.seller.id, name: offer.seller.name } })
  }
  const images = [...new Set([variant?.image ?? '', ...product.images].filter(Boolean))]
  return (
    <>
      <Header onBack={onBack} {...(basket?.lines.length ? { right: <TextLink label="Basket" onPress={onBasket} /> } : {})} title={product.brand} />
      <Body hasFooter>
        {images.length > 1 ? <Photos photos={images} /> : <Photo icon={icons.bag} style={styles.cover} uri={images[0] ?? ''} />}
        <View style={styles.group}>
          <Words style={styles.name}>{product.name}</Words>
          <Words>{[categoryNames[product.category], product.sizes.map((one) => sizeNames[one]).join(', '), product.stages.map((one) => lifeStageNames[one]).join(', ')].filter(Boolean).join(' · ')}</Words>
        </View>
        <Warnings warnings={ends ? [...warnings, { kind: 'expires_soon', text: `The date on this pack is ${showDay(ends)}.` }] : warnings} />
        {product.safetyNote !== '' && <View style={box.card}><Words style={text.strong}>Safety</Words><Words>{product.safetyNote}</Words></View>}
        {pet && data.needsVetNote && <NoteCard note={data.vetNote} onSaved={onReload} pet={pet} user={user} />}

        {pet && suggestion && suggested && (
          <View style={styles.tip}>
            <Words style={text.strong}>{suggested.name} fits {pet.name} best</Words>
            <Words>{suggestion.why}</Words>
            {variant?.id !== suggested.id && <TextLink label={`Choose ${suggested.name}`} onPress={() => setPicked({ id: suggested.id })} />}
          </View>
        )}
        {pet && missing && (
          <View style={styles.tip}>
            <Words style={text.strong}>Which size fits {pet.name}?</Words>
            <Words>The profile has no {missingWords[missing]} yet. Add it, and we show you the right size.</Words>
            <TextLink label={`Open ${pet.name}`} onPress={onPet} />
          </View>
        )}
        {split ? (
          <>
            <Pick label="Size" onPick={(size) => setPicked({ ...now, size })} options={split.sizes.map((one) => [one, one] as const)} value={now.size} />
            <Pick label="Colour" onPick={(colour) => setPicked({ ...now, colour })} options={split.colours.map((one) => [one, one] as const)} value={now.colour} />
          </>
        ) : variants.length > 1 ? (
          <Pick label={isFood ? 'Pack' : 'Size'} onPick={(id) => setPicked({ id })} options={variants.map(({ id, name }) => [id, name] as const)} value={variant?.id} />
        ) : variant && <Words style={text.strong}>{variant.name}</Words>}
        {variant && fitsWords(variant) !== '' && <Words>Made for: {fitsWords(variant)}</Words>}
        {needsGuide && (
          <View style={box.card}>
            <Words style={text.strong}>Size guide</Words>
            <Words>{product.sizeGuide}</Words>
            {variants.filter((one, i) => variants.findIndex((other) => (other.size || other.name) === (one.size || one.name)) === i).map((one) => <Line key={one.id} name={one.size || one.name} value={fitsWords(one)} />)}
          </View>
        )}

        <View style={styles.group}>
          <SectionHead title={offers.length > 1 ? `${offers.length} sellers` : 'Seller'} />
          {offers.length === 0 && <Words>{variant ? `Nobody sells ${variant.name} right now. Choose another one above if it fits too.` : `There is no ${now.colour} in ${now.size}. Choose another size or colour.`}</Words>}
          {offers.map((one) => <OfferRow isOn={one.id === offer?.id} key={one.id} offer={one} onPress={() => setOfferId(one.id)} />)}
        </View>

        {isFood && (
          <View style={box.card}>
            <Words style={text.strong}>Ingredients</Words>
            <Words>{product.ingredients}</Words>
            {product.allergens.length > 0 && <Words style={text.strong}>Has {product.allergens.join(', ')}</Words>}
            <Words style={text.small}>As printed on the pack. An opened pack cannot come back.</Words>
          </View>
        )}
        {!isFood && (product.material !== '' || product.chewStrength !== '' || product.isWashable || (!needsGuide && product.sizeGuide !== '')) && (
          <View style={box.card}>
            {product.material !== '' && <Line name="Material" value={product.material} />}
            {product.chewStrength !== '' && <Words>{chewWords[product.chewStrength]}</Words>}
            {product.isWashable && <Words>It can be washed</Words>}
            {!needsGuide && product.sizeGuide !== '' && <Words>{product.sizeGuide}</Words>}
          </View>
        )}
        {product.category === 'toy' && <Words style={text.small}>A used toy cannot come back.</Words>}
        {product.about !== '' && <Words>{product.about}</Words>}
      </Body>
      <Footer problem="">
        {isInBasket
          ? <Btn icon={icons.bag} label="Go to the basket" onPress={onBasket} />
          : <Btn disabled={!offer || isBlocked} label={isBlocked ? "Add the vet's note first" : offer ? `${pet ? 'Add to basket' : 'Add your pet to buy'} · ${rupees(offer.pricePaise)}` : 'Not available'} onPress={() => (allergy.length ? setAsking(true) : add())} />}
      </Footer>
      {isAsking && (
        <Sheet footer={<Btn label="I know, add it anyway" onPress={add} tone="danger" />} onClose={() => setAsking(false)} title="Please read this first">
          <Warnings warnings={allergy} />
          <Words>Ask your vet if you are not sure.</Words>
          <TextLink label="Do not add it" onPress={() => setAsking(false)} />
        </Sheet>
      )}
    </>
  )
}

/** One seller of the chosen variant. The price with the delivery is what counts. */
function OfferRow({ offer, isOn, onPress }: { offer: OfferDto; isOn: boolean; onPress: () => void }) {
  const { seller } = offer
  const isGone = offer.available === 0
  return (
    <Press accessibilityLabel={`${seller.name}, ${rupees(offer.totalPaise)} with delivery${isGone ? ', sold out' : ''}`} accessibilityRole="radio" accessibilityState={{ checked: isOn, disabled: isGone }} disabled={isGone} onPress={onPress} style={[box.card, isOn && styles.on]}>
      <View style={box.between}>
        <Words style={[text.strong, box.fill]}>{seller.name}</Words>
        <Words style={styles.price}>{rupees(offer.totalPaise)}</Words>
      </View>
      <Words>{rupees(offer.pricePaise)} + {offer.deliveryPaise ? `${rupees(offer.deliveryPaise)} delivery` : 'free delivery'}{offer.perKgPaise === null ? '' : ` · ${rupees(offer.perKgPaise)} for 1 kg`}</Words>
      <Words>{seller.city} · comes in about {dayWords(offer.deliveryDays)}</Words>
      {seller.ratingCount > 0 ? <View style={box.row}><Stars value={seller.rating} /><Words>{seller.rating} ({seller.ratingCount})</Words></View> : <Words>New here</Words>}
      <Expiry expiresOn={offer.expiresOn} />
      {isGone ? <Words style={text.error}>Sold out</Words> : offer.available < 5 ? <Words>Only {offer.available} left</Words> : null}
    </Press>
  )
}

const styles = StyleSheet.create({
  cover: { borderRadius: 22, height: 200, width: '100%' },
  group: { gap: 12 },
  name: { color: k.text, fontSize: 20, fontWeight: '700', lineHeight: 26 },
  on: { borderColor: k.accent },
  price: { color: k.text, fontSize: 16, fontWeight: '700' },
  tip: { backgroundColor: k.tint, borderRadius: 18, gap: 4, padding: 14 },
})
