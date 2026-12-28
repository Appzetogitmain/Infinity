import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { BackHandler, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Concern } from '@shared/contracts/pet-care'
import { bookingSchema, petSchema, walkSchema } from '@shared/contracts/pet-care'
import { goingSchema } from '@shared/contracts/pet-care/features'
import type { FeatureId } from '@shared/contracts/pet-care/features'
import { staySchema } from '@shared/contracts/pet-care/stays'
import type { StayOffer } from '@shared/contracts/pet-care/stays'
import { z } from 'zod'
import { api } from '../../api'
import type { User } from '../../auth'
import { Addresses, NewAddress } from '../../kit/Addresses'
import { useAddressBook } from '../../kit/addressBook'
import { Stack, usePages } from '../../kit/pages'
import { Page } from '../../kit/parts'
import { useLoad } from '../../kit/useLoad'
import { Booking } from './Booking'
import { Emergency, Find } from './Find'
import { History, Home } from './Home'
import { Pet } from './Pet'
import { PetForm } from './PetForm'
import { Pets } from './Pets'
import { Book, Provider } from './Provider'
import { Services } from './Services'
import type { Service } from './Services'
import { AskStay, FindStay, Stay } from './Stay'
import type { StayDays } from './Stay'
import type { Basket } from './ShopParts'
import { RequestWalk, Walk } from './Walk'
import { features } from './features'
import { addDays, today } from './model'
import { Failed, Header, Loading, TabBar, box, icons } from './parts'

type Route =
  | { name: 'pet' | 'edit' | 'provider' | 'booking' | 'walk' | 'stay'; id: string }
  | { name: 'ask-stay'; offer: StayOffer }
  | { name: 'feature'; id: FeatureId; startId?: string | undefined }
  | { name: 'book'; id: string; serviceId: string }
  | { name: 'find'; id: 'veterinary' | 'grooming'; concern?: Concern }
  /** `then`: what was being booked when the pet was asked for. */
  | { name: 'add'; then?: Route }
  | { name: 'emergency' | 'ask-walk' | 'boarding' | 'daycare' | 'addresses' | 'new-address' }

const tabs = [
  { icon: icons.home, key: 'home', label: 'Home' },
  { icon: icons.grid, key: 'services', label: 'Services' },
  { icon: icons.calendar, key: 'bookings', label: 'Bookings' },
  { icon: icons.bag, key: 'shop', label: 'Shop' },
  { icon: icons.person, key: 'profile', label: 'Profile' },
]
/** The height of the bar without the edge of the phone. */
const BAR = 62

const petsSchema = z.array(petSchema)
const fetchPets = () => api('/pet-care/pets', petsSchema)
const fetchGoing = async () => {
  const [bookings, walks, stays, others] = await Promise.all([api('/pet-care/bookings', z.array(bookingSchema)), api('/pet-care/walks', z.array(walkSchema)), api('/pet-care/stays', z.array(staySchema)), api('/pet-care/going', z.array(goingSchema))])
  return { bookings, others, stays, walks }
}

/** The back button of the phone closes this page, and not one of the feature below, which listens too. The last who listens is asked first. */
function BackFirst({ onBack, children }: { onBack: () => void; children: ReactNode }) {
  useEffect(() => {
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack()
      return true
    })
    return () => button.remove()
  }, [onBack])
  return children
}

/** Pet Care (M08) for customers. Opens from the Pet Care card on the home page. */
export function PetCareModule({ user, onClose }: { user: User; onClose: () => void }) {
  const { pages, open, back, home, reset } = usePages<Route>()
  const pets = useLoad(fetchPets)
  const going = useLoad(fetchGoing, 20_000)
  const book = useAddressBook(user.place)
  const { bottom } = useSafeAreaInsets()
  const [tab, setTab] = useState('home')
  /** The services were opened from the search box. */
  const [isSearching, setSearching] = useState(false)
  const [petId, setPetId] = useState('')
  const [basket, setBasket] = useState<Basket>()
  const [stayDays, setStayDays] = useState<StayDays>(() => ({ firstDay: addDays(today(), 1), lastDay: addDays(today(), 3) }))
  const list = pets.data ?? []
  /** The pet that everything is looked up for. Without one everything shows, and the pet is asked for when something is booked. */
  const chosen = list.find(({ id }) => id === petId) ?? list[0]
  const near = book?.address?.location ?? user.place
  const openPet = (id: string) => open({ id, name: 'pet' })
  const openFeature = (id: FeatureId, startId?: string) => open({ id, name: 'feature', startId })
  /** Opens it, or asks for the pet first and opens it then. Pets that could not be loaded are not asked for again. */
  const withPet = (then: Route) => open(chosen || !pets.data ? then : { name: 'add', then })
  const openAddress = () => open({ name: book?.address || book?.addresses.length ? 'addresses' : 'new-address' })

  /** It was saved, but the list could not be loaded again. */
  const waiting = (title: string) => (
    <>
      <Header onBack={back} title={title} />
      {pets.error ? <Failed error={pets.error} onRetry={() => void pets.reload()} /> : <Loading />}
    </>
  )
  const show = (page: Route) => {
    switch (page.name) {
      case 'pet': {
        const pet = list.find(({ id }) => id === page.id)
        if (!pet) return waiting('My pets')
        return (
          <Pet
            onBack={back}
            onChanged={pets.reload}
            onEdit={() => open({ id: pet.id, name: 'edit' })}
            onRemoved={async () => {
              home()
              await pets.reload()
            }}
            pet={pet}
          />
        )
      }
      case 'add':
      case 'edit':
        return (
          <PetForm
            onBack={back}
            onSaved={async ({ id }) => {
              await pets.reload()
              setPetId(id)
              // The page below stays as it was left, and goes on with this pet.
              if (pages.length === 1) return reset({ id, name: 'pet' })
              back()
              if (page.name === 'add' && page.then) open(page.then)
            }}
            pet={page.name === 'edit' ? list.find(({ id }) => id === page.id) : undefined}
            user={user}
          />
        )
      case 'find':
        return <Find concern={page.concern} near={near} onBack={back} onOpen={(id) => open({ id, name: 'provider' })} onPetId={setPetId} petId={chosen?.id} pets={list} work={page.id} />
      case 'emergency':
        return <Emergency near={near} onBack={back} species={chosen?.species ?? 'dog'} />
      case 'provider':
        return <Provider id={page.id} onBack={back} onBook={(serviceId) => withPet({ id: page.id, name: 'book', serviceId })} pet={chosen} />
      case 'book':
        return chosen ? (
          <Book
            address={book?.address}
            id={page.id}
            onAddress={openAddress}
            onBack={back}
            onDone={async (id) => {
              await going.reload()
              reset({ id, name: 'booking' })
            }}
            onPet={() => open({ id: chosen.id, name: 'pet' })}
            pet={chosen}
            serviceId={page.serviceId}
            user={user}
          />
        ) : waiting('Book')
      case 'booking':
        return (
          <Booking
            onPlan={(planId) => open({ id: 'training', name: 'feature', startId: planId })}
            id={page.id}
            onAgain={(id) => {
              // For the same pet as before, not for the one that was looked at last.
              const before = going.data?.bookings.find((one) => one.id === page.id)
              if (before) setPetId(before.pet.id)
              open({ id, name: 'provider' })
            }}
            onBack={back}
            onChanged={() => Promise.all([going.reload(), pets.reload()])}
            user={user}
          />
        )
      case 'ask-walk':
        return (
          <RequestWalk
            address={book?.address}
            dogs={list.filter(({ species }) => species === 'dog')}
            onAddDog={() => open({ name: 'add' })}
            onAddress={openAddress}
            onBack={back}
            onDone={async (id) => {
              await going.reload()
              reset({ id, name: 'walk' })
            }}
          />
        )
      case 'walk':
        return <Walk id={page.id} onAgain={() => open({ name: 'ask-walk' })} onBack={back} onChanged={going.reload} user={user} />
      case 'boarding':
      case 'daycare':
        return <FindStay key={page.name} kind={page.name} days={stayDays} near={near} onBack={back} onDays={setStayDays} onOpen={(offer) => withPet({ name: 'ask-stay', offer })} onPet={() => chosen && openPet(chosen.id)} onPetId={setPetId} pet={chosen} pets={list} />
      case 'ask-stay':
        return chosen ? (
          <AskStay
            days={stayDays}
            near={near}
            offer={page.offer}
            onBack={back}
            onDone={async (id) => {
              await going.reload()
              reset({ id, name: 'stay' })
            }}
            onPet={() => open({ id: chosen.id, name: 'pet' })}
            pet={chosen}
          />
        ) : waiting('Your booking')
      case 'stay':
        return <Stay id={page.id} onAgain={(kind) => open({ name: kind })} onBack={back} onChanged={going.reload} user={user} />
      case 'feature': {
        const { Pages } = features[page.id]
        return (
          <Pages
            address={book?.address}
            basket={basket}
            near={near}
            onAddPet={() => open({ name: 'add' })}
            onAddress={openAddress}
            onBack={back}
            onBasket={setBasket}
            onChanged={going.reload}
            onFeature={openFeature}
            onPet={openPet}
            onPetId={setPetId}
            onPetsChanged={pets.reload}
            pet={chosen}
            pets={list}
            startId={page.startId}
            user={user}
          />
        )
      }
      case 'addresses':
        return book ? <Addresses back={back} book={book} onNew={() => open({ name: 'new-address' })} /> : <Loading />
      case 'new-address':
        return book ? <NewAddress back={back} book={book} /> : <Loading />
    }
  }
  const toHome = () => setTab('home')
  const openers = {
    onBooking: (id: string) => open({ id, name: 'booking' }),
    onFeature: openFeature,
    onOpenWalk: (id: string) => open({ id, name: 'walk' }),
    onStay: (id: string) => open({ id, name: 'stay' }),
  }
  const place = book?.address
  const services: Service[] = [
    { id: 'grooming', onPress: () => open({ id: 'grooming', name: 'find' }) },
    { id: 'boarding', onPress: () => open({ name: 'boarding' }) },
    { id: 'sitting', onPress: () => openFeature('sitting') },
    { id: 'walking', onPress: () => open({ name: 'ask-walk' }) },
    { id: 'food', onPress: () => openFeature('shop') },
    { id: 'adoption', onPress: () => openFeature('adoption') },
    { id: 'vaccination', onPress: () => open({ concern: 'vaccination', id: 'veterinary', name: 'find' }) },
    { id: 'vet', onPress: () => open({ id: 'veterinary', name: 'find' }) },
    { id: 'training', onPress: () => openFeature('training') },
    { id: 'daycare', onPress: () => open({ name: 'daycare' }) },
    { id: 'transport', onPress: () => openFeature('transport') },
    { id: 'photography', onPress: () => openFeature('photography') },
    { id: 'packs', onPress: () => openFeature('packs') },
    { id: 'insurance', onPress: () => openFeature('insurance') },
    { id: 'livestock', onPress: () => openFeature('livestock') },
    { id: 'emergency', onPress: () => open({ name: 'emergency' }) },
  ]
  const openTab = (key: string, search = false) => {
    if (key === 'shop') return openFeature('shop')
    setSearching(search)
    setTab(key)
  }
  return (
    <Page>
      <Stack
        back={back}
        first={() => (
          <>
            <View style={[box.page, { marginBottom: BAR + bottom }]}>
              {/* The first page stays, so that it is where it was left. */}
              <View style={tab === 'home' ? box.fill : { display: 'none' }}>
                <Home
                  {...openers}
                  going={going}
                  name={user.name.trim().split(' ')[0] ?? ''}
                  near={near}
                  onAdd={() => open({ name: 'add' })}
                  onClose={onClose}
                  onEmergency={() => open({ name: 'emergency' })}
                  onFind={() => open({ id: 'veterinary', name: 'find' })}
                  onHistory={() => setTab('bookings')}
                  onPet={openPet}
                  onPlace={openAddress}
                  onProvider={(id) => open({ id, name: 'provider' })}
                  onSearch={() => openTab('services', true)}
                  onServices={() => openTab('services')}
                  pets={pets}
                  place={place?.city || user.place?.name || user.city || ''}
                  services={services}
                />
              </View>
              {tab === 'bookings' && <History {...openers} going={going} onBack={toHome} onLook={toHome} />}
              {tab === 'services' && <Services isInFront={pages.length === 0} isSearching={isSearching} services={services} />}
              {tab === 'profile' && <Pets name={user.name} onAdd={() => open({ name: 'add' })} onAddresses={openAddress} onBookings={() => setTab('bookings')} onEmergency={() => open({ name: 'emergency' })} onBack={toHome} onOpen={openPet} pets={pets} />}
            </View>
            <TabBar active={tab} isFull onPress={openTab} tabs={tabs} />
          </>
        )}
        onClose={tab === 'home' ? onClose : toHome}
        pages={pages}
        show={(page) => <View style={box.page}>{page.name === 'feature' ? show(page) : <BackFirst onBack={back}>{show(page)}</BackFirst>}</View>}
      />
    </Page>
  )
}
