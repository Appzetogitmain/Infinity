import { useCallback, useDeferredValue, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { MAX_QUANTITY, accessoryCategories, categoryNames, foodCategories, productCardSchema } from '@shared/contracts/pet-care/shop'
import type { ProductCard, ProductCategory, ProductKind } from '@shared/contracts/pet-care/shop'
import type { PetDto } from '@shared/contracts/pet-care'
import { z } from 'zod'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { Stack, usePages } from '../../kit/pages'
import { useLoad } from '../../kit/useLoad'
import { Emergency } from './Find'
import { BasketPage } from './ShopBasket'
import { Order, Orders } from './ShopOrder'
import { WarningLines } from './ShopParts'
import type { Basket } from './ShopParts'
import { ProductView } from './ShopProduct'
import type { FeatureProps } from './features'
import { Body, Btn, Chip, Failed, Footer, Header, Loading, Notice, Photo, Pick, Press, SearchBox, Sheet, TextLink, Words, box, icons, k, text } from './parts'

type Route = { name: 'product'; id: string } | { name: 'order'; id: string; isNew?: boolean } | { name: 'basket' | 'orders' | 'vets' }

/** Food (M08-F08) and accessories (M08-F09). */
export function ShopPages({ user, pets, pet, near, address, startId, basket, onBasket: setBasket, onPet, onPetId, onAddPet, onAddress, onBack, onChanged }: FeatureProps) {
  const { pages, open, back, reset } = usePages<Route>()
  /** Waits for the owner's word, because the basket holds things of another seller or for another pet. */
  const [asking, setAsking] = useState<{ basket: Basket; opens: boolean }>()
  const count = basket?.lines.reduce((sum, line) => sum + line.quantity, 0) ?? 0
  const openBasket = () => open({ name: 'basket' })

  const add = (next: Basket, opens = false) => {
    if (basket?.lines.length && (basket.seller.id !== next.seller.id || basket.petId !== next.petId)) return setAsking({ basket: next, opens })
    const lines = [...(basket?.lines ?? [])]
    next.lines.forEach((line) => {
      const at = lines.findIndex(({ offerId }) => offerId === line.offerId)
      if (at < 0) return lines.push(line)
      lines[at] = { ...line, isRead: line.isRead || lines[at]!.isRead, quantity: Math.min(MAX_QUANTITY, lines[at]!.quantity + line.quantity) }
    })
    setBasket({ ...next, lines })
    if (opens) openBasket()
  }

  const order = (id: string, onLeave: () => void, isNew = false) => (
    <Order id={id} isNew={isNew} onAgain={(next) => add(next, true)} onBack={onLeave} onChanged={onChanged} onVets={() => open({ name: 'vets' })} user={user} />
  )
  const show = (page: Route) => {
    switch (page.name) {
      case 'product':
        return <ProductView basket={basket} id={page.id} onAdd={add} onBack={back} onAddPet={onAddPet} onBasket={openBasket} onPet={() => pet && onPet(pet.id)} pet={pet} user={user} />
      case 'basket':
        return (
          <BasketPage
            address={address}
            basket={basket}
            onAddress={onAddress}
            onBack={back}
            onBasket={setBasket}
            onOnly={(next) => setAsking({ basket: next, opens: false })}
            onOrdered={async (id) => {
              reset({ id, isNew: true, name: 'order' })
              setBasket(undefined)
              await onChanged()
            }}
            pet={pets.find(({ id }) => id === basket?.petId)}
            user={user}
          />
        )
      case 'orders':
        return <Orders onBack={back} onOpen={(id) => open({ id, name: 'order' })} />
      case 'order':
        return order(page.id, back, page.isNew)
      case 'vets':
        return <Emergency near={near} onBack={back} species={pet?.species ?? 'dog'} />
    }
  }
  return (
    <>
      <Stack
        back={back}
        first={() => startId ? order(startId, onBack) : <Browse count={count} onBack={onBack} onBasket={openBasket} onOpen={(id) => open({ id, name: 'product' })} onOrders={() => open({ name: 'orders' })} onPetId={onPetId} pet={pet} pets={pets} />}
        onClose={onBack}
        pages={pages}
        show={(page) => <View style={box.page}>{show(page)}</View>}
      />
      {asking && basket && (
        <Sheet
          footer={
            <Btn label="Start a new basket" onPress={() => {
              setBasket(asking.basket)
              setAsking(undefined)
              if (asking.opens) openBasket()
            }} />
          }
          onClose={() => setAsking(undefined)}
          title="Start a new basket?"
        >
          <Words>
            {basket.seller.id !== asking.basket.seller.id
              ? `Your basket has products of ${basket.seller.name}. An order has one seller, so a basket with ${asking.basket.seller.name} starts empty.`
              : `Your basket is for ${pets.find(({ id }) => id === basket.petId)?.name ?? 'another pet'}. An order is for one pet, so that its allergies can be checked.`}
          </Words>
          <TextLink label="Keep my basket" onPress={() => setAsking(undefined)} />
        </Sheet>
      )}
    </>
  )
}

const cardsSchema = z.array(productCardSchema)
const ALL = 'all'
type Sort = 'price' | 'per_kg' | 'name'
const kinds = [['food', 'Food'], ['accessory', 'Accessories']] as const

/** What the pet can use, or everything for someone who only looks around, with the cheapest price of each product. */
function Browse({ pet: chosen, pets, count, onPetId, onOpen, onOrders, onBasket, onBack }: {
  pet: PetDto | undefined
  pets: PetDto[]
  count: number
  onPetId: (id: string) => void
  onOpen: (id: string) => void
  onOrders: () => void
  onBasket: () => void
  onBack: () => void
}) {
  /** Shows the products for every animal, also to someone who has a pet. */
  const [isAll, setAll] = useState(false)
  const pet = isAll ? undefined : chosen
  const [kind, setKind] = useState<ProductKind>('food')
  const [category, setCategory] = useState<ProductCategory>()
  const [typed, setTyped] = useState('')
  const [chosenSort, setSort] = useState<Sort>('price')
  const search = useDeferredValue(typed.trim())
  const isFood = kind === 'food'
  const sort = !isFood && chosenSort === 'per_kg' ? 'price' : chosenSort
  const query = `kind=${kind}&sort=${sort}${category ? `&category=${category}` : ''}${search ? `&search=${encodeURIComponent(search)}` : ''}`
  const load = useCallback(() => api(`/pet-care/shop/products?${pet ? `petId=${pet.id}&` : ''}${query}`, cardsSchema), [pet, query])
  const { data, error, isLoading, reload } = useLoad(load, 0, `pet-care/shop/${pet?.id ?? ''}?${query}`)
  const sorts: (readonly [Sort, string])[] = [['price', 'Cheapest'], ...(isFood ? [['per_kg', 'Price for 1 kg'] as const] : []), ['name', 'Name']]
  return (
    <>
      <Header onBack={onBack} right={<TextLink label="My orders" onPress={onOrders} />} title="Pet shop" />
      <Body hasFooter={count > 0}>
        {pets.length > 0 && (
          <Pick
            label="For"
            onPick={(id) => {
              setAll(id === ALL)
              if (id !== ALL) onPetId(id)
            }}
            options={[...pets.map(({ id, name }) => [id, name] as const), [ALL, 'All animals'] as const]}
            value={pet?.id ?? ALL}
          />
        )}
        <SearchBox editable label={'Name or brand'} onChange={setTyped} value={typed} />
        <View style={styles.chips}>
          {kinds.map(([id, name]) => (
            <Chip key={id} label={name} on={id === kind} onPress={() => {
              setKind(id)
              setCategory(undefined)
            }} />
          ))}
        </View>
        <ScrollView contentContainerStyle={box.chips} horizontal showsHorizontalScrollIndicator={false} style={box.bleed}>
          <Chip label="All" on={!category} onPress={() => setCategory(undefined)} />
          {(isFood ? foodCategories : accessoryCategories).map((one) => <Chip key={one} label={categoryNames[one]} on={one === category} onPress={() => setCategory(one)} />)}
        </ScrollView>
        <Pick label="Sort by" onPick={setSort} options={sorts} value={sort} />
        {error && !isLoading && !data ? <Failed error={error} onRetry={() => void reload()} /> : isLoading || !data ? <Loading /> : (
          <>
            {data.length === 0 && <Notice body={search || category ? 'Try another word, or all categories.' : `No seller has something ${pet ? `for ${pet.name} ` : ''}right now.${pet ? ' Look at all animals, or come back later.' : ' Please look again later.'}`} icon={icons.search} title="Nothing found" />}
            {data.map((card) => <Card card={card} key={card.id} onPress={() => onOpen(card.id)} />)}
          </>
        )}
      </Body>
      {count > 0 && <Footer problem=""><Btn icon={icons.bag} label={`Basket, ${count} ${count === 1 ? 'piece' : 'pieces'}`} onPress={onBasket} /></Footer>}
    </>
  )
}

const Card = ({ card, onPress }: { card: ProductCard; onPress: () => void }) => (
  <Press accessibilityLabel={`${card.brand} ${card.name}, from ${rupees(card.fromPaise)}${card.warnings.map((one) => `. ${one.text}`).join('')}`} onPress={onPress} style={[box.card, styles.card]}>
    <Photo icon={icons.bag} style={styles.photo} uri={card.image} />
    <View style={styles.words}>
      <Words style={text.small}>{card.brand} · {categoryNames[card.category]}</Words>
      <Words style={styles.name}>{card.name}</Words>
      <Words style={text.strong}>From {rupees(card.fromPaise)}</Words>
      <Words>{[card.perKgPaise === null ? '' : `from ${rupees(card.perKgPaise)} for 1 kg`, `${card.sellers} ${card.sellers === 1 ? 'seller' : 'sellers'}`].filter(Boolean).join(' · ')}</Words>
      <WarningLines warnings={card.warnings} />
    </View>
  </Press>
)

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  name: { color: k.text, fontSize: 16, fontWeight: '700', lineHeight: 21 },
  photo: { borderRadius: 18, height: 100, width: 88 },
  words: { flex: 1, gap: 3 },
})
