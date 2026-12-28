import { View } from 'react-native'
import type { Tab } from '../../kit/look'
import { Stack } from '../../kit/pages'
import { Page } from '../../kit/parts'
import { BookingPage, Bookings } from './Bookings'
import { Browse, Gyms } from './Browse'
import { Classes } from './Classes'
import { MembershipPage, Memberships } from './Memberships'
import { box, icons, TabBar } from './parts'
import { Resources, Slots } from './Slots'
import { Batches, Choose, Offers, PackagePage, Services } from './Packages'
import { Progress } from './Progress'
import { Receipt } from './Receipt'
import { FitnessProvider, useFitness } from './store'
import type { Props, Route } from './store'
import { Venue } from './Venue'
import { VenueMap } from './VenueMap'

/** Fitness & Sports (M07) for customers. Opens from the Fitness card on the home page. */
export function FitnessModule(props: Props) {
  return (
    <FitnessProvider {...props}>
      <Page>
        <Pages />
      </Page>
    </FitnessProvider>
  )
}

const tabs: Tab[] = [
  { icon: icons.house, key: 'home', label: 'Home' },
  { icon: icons.dumbbell, key: 'classes', label: 'Classes' },
  { icon: icons.calendar, key: 'bookings', label: 'Bookings' },
  { icon: icons.card, key: 'memberships', label: 'Memberships' },
]

function Pages() {
  const { pages, back, onClose, home, reset, tab } = useFitness()
  const go = (key: string) => {
    if (key === 'home') home()
    else if (key === 'classes' || key === 'bookings' || key === 'memberships') reset({ name: key })
  }
  const show = (page: Route) => {
    switch (page.name) {
      case 'classes':
        return <Classes first={page.id} />
      case 'gyms':
        return <Gyms />
      case 'activities':
        return <Services />
      case 'offers':
        return <Offers key={page.service ?? 'trials'} service={page.service} />
      case 'choose':
        return <Choose offer={page.offer} packageId={page.packageId} service={page.service} venueId={page.venueId} />
      case 'batches':
        return <Batches />
      case 'package':
        return <PackagePage id={page.id} />
      case 'receipt':
        return <Receipt id={page.id} />
      case 'progress':
        return <Progress />
      case 'trainers':
        return <Resources kind="trainer" />
      case 'courts':
        return <Resources kind="space" />
      case 'slots':
        return <Slots id={page.id} moving={page.moving} use={{ offer: page.offer, packageId: page.packageId }} />
      case 'map':
        return <VenueMap />
      case 'bookings':
        return <Bookings />
      case 'memberships':
        return <Memberships />
      case 'venue':
        return <Venue id={page.id} />
      case 'booking':
        return <BookingPage id={page.id} />
      case 'membership':
        return <MembershipPage id={page.id} />
    }
  }
  return (
    <>
      <Stack
        back={back}
        first={() => (
          <View style={box.page}>
            <Browse />
          </View>
        )}
        onClose={onClose}
        pages={pages}
        show={(page) => <View style={box.page}>{show(page)}</View>}
      />
      {tab !== '' && <TabBar active={tab} isFull onPress={go} tabs={tabs} />}
    </>
  )
}
