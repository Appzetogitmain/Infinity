import { useCallback, useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import type { GestureResponderEvent } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { featuresSchema, healthcareHomePageSchema, healthcareHomeSchema, specialtyNames } from '@shared/contracts/healthcare'
import type { Specialty } from '@shared/contracts/healthcare'
import { api } from '../../api'
import type { User } from '../../auth'
import { useAddressBook } from '../../kit/addressBook'
import { Addresses, NewAddress } from '../../kit/Addresses'
import { Stack, usePages } from '../../kit/pages'
import { Page } from '../../kit/parts'
import { useLoad } from '../../kit/useLoad'
import { Letters } from '../../ui'
import { AmbulancesPage } from './Ambulances'
import { AppointmentPage, AppointmentsPage } from './Appointments'
import { BookPage } from './Book'
import { BrowsePage } from './Browse'
import { CallPage } from './Call'
import { ChatPage } from './Chat'
import { DoctorPage, OfferPage, PlacePage } from './Details'
import { Home } from './Home'
import { IntakePage, PrescriptionPage } from './Medical'
import { listsOf, tabLists } from './model'
import { Loading, TabBar, box, icons, specialtyIcons, useSmall } from './parts'
import { ProfilePage } from './Profile'
import { RecordsPage } from './Records'
import { HealthcareContext, useHealthcare } from './store'
import type { Route } from './store'

const letters = { fontFamily: 'Figtree' }
const fetchFeatures = () => api('/healthcare/features', featuresSchema)
const fetchHome = () => api('/healthcare/home', healthcareHomePageSchema)
/** Without an answer the page still opens, so the emergency numbers are always there. */
const firstHome = { banners: [], home: healthcareHomeSchema.parse({}) }
const nothing = { chat: false, onlineConsultation: false, records: false }

type TabId = 'home' | 'doctors' | 'care' | 'bookings' | 'records'
/** The height of the bar without the edge of the phone. */
const BAR = 62

/** Healthcare & Medical (M06) for customers: doctors, online consultations, care at home, check-ups and records. */
export function HealthcareModule({ user, onClose, onLocation, onNotifications }: { user: User; onClose: () => void; onLocation: (event: GestureResponderEvent) => void; onNotifications: (event: GestureResponderEvent) => void }) {
  const { pages, open, back, reset } = usePages<Route>()
  const book = useAddressBook(user.place)
  const features = useLoad(fetchFeatures, 0, 'healthcare-features').data ?? nothing
  const { data: { banners, home } = firstHome, reload: reloadHome } = useLoad(fetchHome, 0, 'healthcare-home')
  const nameOf = useCallback((specialty: Specialty) => home.specialties.find(({ id }) => id === specialty)?.name ?? specialtyNames[specialty], [home])
  const lists = useMemo(() => listsOf(home), [home])
  const [tab, setTab] = useState<TabId>('home')
  /** The back button of the phone goes to the first tab before it closes Healthcare. */
  const goHome = useCallback(() => setTab('home'), [])
  const value = useMemo(
    () => ({ back, banners, book, features, home, lists, nameOf, onClose, onLocation, onNotifications, open, reloadHome, reset, user }),
    [back, banners, book, features, home, lists, nameOf, onClose, onLocation, onNotifications, open, reloadHome, reset, user]
  )
  return (
    <HealthcareContext value={value}>
      <Page>
        <Letters value={letters}>
          <View style={box.page}>
            <Stack back={back} first={(isInFront) => <Tabs isInFront={isInFront} onTab={setTab} tab={tab} />} onClose={tab === 'home' ? onClose : goHome} pages={pages} show={(page, isInFront) => <View style={box.page}>{showPage(page, isInFront)}</View>} />
          </View>
        </Letters>
      </Page>
    </HealthcareContext>
  )
}

/** The main pages, with the bar below them. A tab that was opened stays as it was left. */
function Tabs({ tab, isInFront, onTab }: { tab: TabId; isInFront: boolean; onTab: (tab: TabId) => void }) {
  const { features, lists } = useHealthcare()
  const { bottom } = useSafeAreaInsets()
  const isSmall = useSmall()
  const [opened, setOpened] = useState<TabId[]>(['home'])
  const doctors = lists.find((id) => tabLists.doctors.some((one) => one === id))
  const care = lists.find((id) => tabLists.care.some((one) => one === id))
  const tabs = [
    { icon: icons.home, key: 'home', label: 'Home' },
    // Nothing shows that an admin hid, or that this server does not offer.
    ...(doctors ? [{ icon: specialtyIcons.general, key: 'doctors', label: 'Doctors' }] : []),
    ...(care ? [{ icon: icons.heart, key: 'care', label: 'Care' }] : []),
    { icon: icons.calendar, key: 'bookings', label: isSmall ? 'Bookings' : 'Appointments' },
    ...(features.records ? [{ icon: icons.document, key: 'records', label: 'Records' }] : []),
  ]
  const active = tabs.some(({ key }) => key === tab) ? tab : 'home'
  const goHome = () => onTab('home')
  const show = (id: TabId) => {
    const isShown = isInFront && id === active
    switch (id) {
      case 'home':
        return <Home isInFront={isShown} />
      case 'doctors':
        return doctors && <BrowsePage list={doctors} onBack={goHome} only={tabLists.doctors} />
      case 'care':
        return care && <BrowsePage list={care} onBack={goHome} only={tabLists.care} />
      case 'bookings':
        return <AppointmentsPage isInFront={isShown} onBack={goHome} />
      case 'records':
        return <RecordsPage onBack={goHome} />
    }
  }
  const press = (key: string) => {
    const next = key as TabId
    setOpened((now) => (now.includes(next) ? now : [...now, next]))
    onTab(next)
  }
  return (
    <View style={[box.page, { paddingBottom: BAR + bottom }]}>
      {opened.map((id) => <View aria-hidden={id !== active} key={id} style={id === active ? box.page : styles.hidden}>{show(id)}</View>)}
      <TabBar active={active} isFull onPress={press} tabs={tabs} />
    </View>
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
    case 'intake':
      return <IntakePage appointment={page.appointment} />
    case 'prescription':
      return <PrescriptionPage appointment={page.appointment} />
    case 'appointment':
      return <AppointmentPage id={page.id} isInFront={isInFront} problem={page.problem} />
    case 'profile':
      return <ProfilePage />
    case 'appointments':
      return <AppointmentsPage isInFront={isInFront} />
  }
}

function AddressPage({ isNew }: { isNew: boolean }) {
  const { back, book, open } = useHealthcare()
  if (!book) return <Loading />
  return isNew ? <NewAddress back={back} book={book} /> : <Addresses back={back} book={book} onNew={() => open({ name: 'newAddress' })} />
}

const styles = StyleSheet.create({ hidden: { display: 'none' } })
