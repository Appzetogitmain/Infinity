import { useCallback, useMemo } from 'react'
import { View } from 'react-native'
import { featuresSchema, healthcareHomePageSchema, healthcareHomeSchema, specialtyNames } from '@shared/contracts/healthcare'
import type { Specialty } from '@shared/contracts/healthcare'
import { api } from '../../api'
import type { User } from '../../auth'
import { useAddressBook } from '../../kit/addressBook'
import { Addresses, NewAddress } from '../../kit/Addresses'
import { Stack, usePages } from '../../kit/pages'
import { Page } from '../../kit/parts'
import { useLoad } from '../../kit/useLoad'
import { AmbulancesPage } from './Ambulances'
import { AppointmentPage, AppointmentsPage } from './Appointments'
import { BookPage } from './Book'
import { BrowsePage } from './Browse'
import { CallPage } from './Call'
import { ChatPage } from './Chat'
import { DoctorPage, OfferPage, PlacePage } from './Details'
import { Home } from './Home'
import { listsOf } from './model'
import { Loading, box } from './parts'
import { RecordsPage } from './Records'
import { HealthcareContext, useHealthcare } from './store'
import type { Route } from './store'

const fetchFeatures = () => api('/healthcare/features', featuresSchema)
const fetchHome = () => api('/healthcare/home', healthcareHomePageSchema)
/** Without an answer the page still opens, so the emergency numbers are always there. */
const firstHome = { banners: [], home: healthcareHomeSchema.parse({}) }
const nothing = { chat: false, onlineConsultation: false, records: false }

/** Healthcare & Medical (M06) for customers: doctors, online consultations, care at home, check-ups and records. */
export function HealthcareModule({ user, onClose }: { user: User; onClose: () => void }) {
  const { pages, open, back, reset } = usePages<Route>()
  const book = useAddressBook(user.place)
  const features = useLoad(fetchFeatures, 0, 'healthcare-features').data ?? nothing
  const { data: { banners, home } = firstHome, reload: reloadHome } = useLoad(fetchHome, 0, 'healthcare-home')
  const nameOf = useCallback((specialty: Specialty) => home.specialties.find(({ id }) => id === specialty)?.name ?? specialtyNames[specialty], [home])
  const lists = useMemo(() => listsOf(home, features), [features, home])
  const value = useMemo(
    () => ({ back, banners, book, features, home, lists, nameOf, onClose, open, reloadHome, reset, user }),
    [back, banners, book, features, home, lists, nameOf, onClose, open, reloadHome, reset, user]
  )
  return (
    <HealthcareContext value={value}>
      <Page>
        <View style={box.page}>
          <Stack back={back} first={(isInFront) => <Home isInFront={isInFront} />} onClose={onClose} pages={pages} show={(page, isInFront) => <View style={box.page}>{showPage(page, isInFront)}</View>} />
        </View>
      </Page>
    </HealthcareContext>
  )
}

function showPage(page: Route, isInFront: boolean) {
  switch (page.name) {
    case 'browse':
      return <BrowsePage list={page.list} startSpecialty={page.specialty} />
    case 'doctor':
      return <DoctorPage id={page.id} startOnline={page.online ?? false} />
    case 'offer':
      return <OfferPage id={page.id} />
    case 'place':
      return <PlacePage id={page.id} />
    case 'book':
      return <BookPage item={page.item} startAt={page.startAt} />
    case 'addresses':
    case 'newAddress':
      return <AddressPage isNew={page.name === 'newAddress'} />
    case 'call':
      return <CallPage appointment={page.appointment} />
    case 'chat':
      return <ChatPage appointment={page.appointment} />
    case 'ambulances':
      return <AmbulancesPage />
    case 'records':
      return <RecordsPage appointment={page.appointment} />
    case 'appointment':
      return <AppointmentPage id={page.id} isInFront={isInFront} problem={page.problem} />
    case 'appointments':
      return <AppointmentsPage isInFront={isInFront} />
  }
}

function AddressPage({ isNew }: { isNew: boolean }) {
  const { back, book, open } = useHealthcare()
  if (!book) return <Loading />
  return isNew ? <NewAddress back={back} book={book} /> : <Addresses back={back} book={book} onNew={() => open({ name: 'newAddress' })} />
}
