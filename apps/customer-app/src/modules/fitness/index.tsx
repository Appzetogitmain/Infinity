import { View } from 'react-native'
import type { User } from '../../auth'
import type { Tab } from '../../kit/look'
import { Stack } from '../../kit/pages'
import { Page } from '../../kit/parts'
import { BookingPage, Bookings } from './Bookings'
import { Browse } from './Browse'
import { Classes } from './Classes'
import { MembershipPage, Memberships } from './Memberships'
import { box, icons, TabBar } from './parts'
import { FitnessProvider, useFitness } from './store'
import type { Route } from './store'
import { Venue } from './Venue'

/** Fitness & Sports (M07) for customers. Opens from the Fitness card on the home page. */
export function FitnessModule({ user, onClose }: { user: User; onClose: () => void }) {
  return (
    <FitnessProvider onClose={onClose} user={user}>
      <Page>
        <Pages />
      </Page>
    </FitnessProvider>
  )
}

const tabs: Tab[] = [
  { icon: icons.house, key: 'home', label: 'Home' },
  { icon: icons.clock, key: 'classes', label: 'Classes' },
  { icon: icons.receipt, key: 'bookings', label: 'Bookings' },
  { icon: icons.person, key: 'memberships', label: 'Memberships' },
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
        return <Classes />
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
