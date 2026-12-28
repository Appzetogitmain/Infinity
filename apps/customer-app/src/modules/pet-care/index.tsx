import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { BackHandler, View } from 'react-native'
import { bookingSchema, petSchema, walkSchema, workNames } from '@shared/contracts/pet-care'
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
import { AskStay, FindStay, Stay } from './Stay'
import type { StayDays } from './Stay'
import { RequestWalk, Walk } from './Walk'
import { features } from './features'
import { addDays, today } from './model'
import { Failed, Header, Loading, box } from './parts'

type Route =
  | { name: 'pet' | 'edit' | 'provider' | 'booking' | 'walk' | 'stay'; id: string }
  | { name: 'ask-stay'; offer: StayOffer }
  | { name: 'feature'; id: FeatureId; startId?: string | undefined }
  | { name: 'book'; id: string; serviceId: string }
  | { name: 'find'; id: 'veterinary' | 'grooming' }
  | { name: 'add' | 'pets' | 'emergency' | 'ask-walk' | 'boarding' | 'daycare' | 'history' | 'addresses' | 'new-address' }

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
  const [petId, setPetId] = useState('')
  const [stayDays, setStayDays] = useState<StayDays>(() => ({ firstDay: addDays(today(), 1), lastDay: addDays(today(), 3) }))
  const list = pets.data ?? []
  /** The pet that vets and groomers are looked up for. */
  const chosen = list.find(({ id }) => id === petId) ?? list[0]
  const near = book?.address?.location ?? user.place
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
      case 'pets':
        return <Pets onAdd={() => open({ name: 'add' })} onBack={back} onOpen={(id) => open({ id, name: 'pet' })} pets={list} />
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
              // A feature below stays open, with what was chosen in it.
              if (!pages.some(({ name }) => name === 'feature')) return reset({ id, name: 'pet' })
              setPetId(id)
              back()
            }}
            pet={page.name === 'edit' ? list.find(({ id }) => id === page.id) : undefined}
            user={user}
          />
        )
      case 'find':
        return chosen ? <Find near={near} onBack={back} onOpen={(id) => open({ id, name: 'provider' })} onPetId={setPetId} petId={chosen.id} pets={list} work={page.id} /> : waiting('Find')
      case 'emergency':
        return <Emergency near={near} onBack={back} species={chosen?.species ?? 'dog'} />
      case 'provider':
        return chosen ? <Provider id={page.id} onBack={back} onBook={(serviceId) => open({ id: page.id, name: 'book', serviceId })} pet={chosen} /> : waiting('Partner')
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
        return chosen ? (
          <FindStay key={page.name} kind={page.name} days={stayDays} near={near} onBack={back} onDays={setStayDays} onOpen={(offer) => open({ name: 'ask-stay', offer })} onPet={() => open({ id: chosen.id, name: 'pet' })} onPetId={setPetId} pet={chosen} pets={list} />
        ) : waiting(workNames[page.name])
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
        const { needsPet, title, Pages } = features[page.id]
        // Someone without a pet is asked for it by the first page.
        if (needsPet && !chosen) return waiting(title)
        return (
          <Pages
            address={book?.address}
            near={near}
            onAddPet={() => open({ name: 'add' })}
            onAddress={openAddress}
            onBack={back}
            onChanged={going.reload}
            onFeature={(id, startId) => open({ id, name: 'feature', startId })}
            onPet={(id) => open({ id, name: 'pet' })}
            onPetId={setPetId}
            onPetsChanged={pets.reload}
            pet={chosen}
            pets={list}
            startId={page.startId}
            user={user}
          />
        )
      }
      case 'history':
        return <History going={going.data} onFeature={(id, startId) => open({ id, name: 'feature', startId })} onBack={back} onBooking={(id) => open({ id, name: 'booking' })} onOpenWalk={(id) => open({ id, name: 'walk' })} onStay={(id) => open({ id, name: 'stay' })} />
      case 'addresses':
        return book ? <Addresses back={back} book={book} onNew={() => open({ name: 'new-address' })} /> : <Loading />
      case 'new-address':
        return book ? <NewAddress back={back} book={book} /> : <Loading />
    }
  }
  return (
    <Page>
      <Stack
        back={back}
        first={() => (
          <Home
            going={going}
            onAdd={() => open({ name: 'add' })}
            onBooking={(id) => open({ id, name: 'booking' })}
            onClose={onClose}
            onEmergency={() => open({ name: 'emergency' })}
            onFeature={(id, startId) => open({ id, name: 'feature', startId })}
            onFind={(id) => open({ id, name: 'find' })}
            onHistory={() => open({ name: 'history' })}
            onOpenWalk={(id) => open({ id, name: 'walk' })}
            onPet={(id) => open({ id, name: 'pet' })}
            onPets={() => open({ name: 'pets' })}
            onBoarding={() => open({ name: 'boarding' })}
            onDaycare={() => open({ name: 'daycare' })}
            onStay={(id) => open({ id, name: 'stay' })}
            onWalk={() => open({ name: 'ask-walk' })}
            pets={pets}
          />
        )}
        onClose={onClose}
        pages={pages}
        show={(page) => <View style={box.page}>{page.name === 'feature' ? show(page) : <BackFirst onBack={back}>{show(page)}</BackFirst>}</View>}
      />
    </Page>
  )
}
