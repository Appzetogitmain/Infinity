import { StyleSheet, View } from 'react-native'
import type { User } from '../../auth'
import { Help, Invite, Safety, Ticket, Wallet } from './Account'
import { Book } from './Book'
import { Chat } from './Chat'
import { Home } from './Home'
import { Rent, RentalPage } from './Rental'
import { RidePage } from './Ride'
import { Trips } from './Trips'
import { Page, useBack } from './parts'
import { TaxiProvider, useTaxi } from './store'
import type { Route } from './store'

/** Mobility & Transport (M01) for customers. Opens from the Mobility card on the home page. */
export function MobilityModule({ user, onClose }: { user: User; onClose: () => void }) {
  return (
    <TaxiProvider onClose={onClose} user={user}>
      <Page>
        <Pages />
      </Page>
    </TaxiProvider>
  )
}

/** The first page with the opened ones on top. Pages below stay as they were left. */
function Pages() {
  const { pages, back, onClose } = useTaxi()
  const depth = pages.length

  useBack(depth ? back : onClose)

  return (
    <>
      <View aria-hidden={depth > 0} style={styles.fill}>
        <Home isInFront={depth === 0} />
      </View>
      {pages.map((page, i) => (
        <Page key={`${i}-${page.name}-${'id' in page ? page.id : ''}`}>
          <View aria-hidden={i < depth - 1} style={styles.fill}>
            {show(page, i === depth - 1)}
          </View>
        </Page>
      ))}
    </>
  )
}

function show(page: Route, isInFront: boolean) {
  switch (page.name) {
    case 'book':
      return <Book service={page.service} {...(page.drop ? { drop: page.drop } : {})} />
    case 'ride':
      return <RidePage id={page.id} isInFront={isInFront} />
    case 'chat':
      return <Chat id={page.id} />
    case 'trips':
      return <Trips />
    case 'rent':
      return <Rent />
    case 'rental':
      return <RentalPage id={page.id} />
    case 'wallet':
      return <Wallet />
    case 'safety':
      return <Safety />
    case 'help':
      return <Help />
    case 'ticket':
      return <Ticket id={page.id} />
    case 'invite':
      return <Invite />
  }
}

const styles = StyleSheet.create({ fill: { flex: 1 } })
