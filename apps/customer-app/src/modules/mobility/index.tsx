import { View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { User } from '../../auth'
import { Icon, color, themed } from '../../ui'
import { AskHelp, Help, Invite, Safety, Ticket, Wallet } from './Account'
import { BookRide } from './BookRide'
import { Chat } from './Chat'
import { Home } from './Home'
import { Outstation } from './Outstation'
import { SendParcel } from './Parcel'
import { AskRental, Rent } from './Rental'
import { RentalPage } from './RentalPage'
import { RidePage } from './Ride'
import { Services } from './Services'
import { Trips } from './Trips'
import { Page, Words, icons, useBack } from './parts'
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
      <Message />
    </>
  )
}

/** A short answer to what was just done, over every page. */
function Message() {
  const { message } = useTaxi()
  const { top } = useSafeAreaInsets()
  if (!message) return null
  return (
    <View accessibilityLiveRegion="assertive" pointerEvents="none" style={[styles.message, { top: top + 10 }, !message.isGood && styles.bad]}>
      <Icon size={18} source={message.isGood ? icons.check : icons.info} tint={color.white} />
      <Words style={styles.text}>{message.text}</Words>
    </View>
  )
}

function show(page: Route, isInFront: boolean) {
  switch (page.name) {
    case 'book':
      return <BookRide isInFront={isInFront} start={page} />
    case 'services':
      return <Services />
    case 'parcel':
      return <SendParcel />
    case 'outstation':
      return <Outstation />
    case 'askRental':
      return <AskRental />
    case 'askHelp':
      return <AskHelp rideId={page.rideId} />
    case 'ride':
      return <RidePage id={page.id} isInFront={isInFront} />
    case 'chat':
      return <Chat id={page.id} />
    case 'trips':
      return <Trips isInFront={isInFront} />
    case 'rent':
      return <Rent isInFront={isInFront} />
    case 'rental':
      return <RentalPage id={page.id} />
    case 'wallet':
      return <Wallet />
    case 'safety':
      return <Safety />
    case 'help':
      return <Help isInFront={isInFront} />
    case 'ticket':
      return <Ticket id={page.id} />
    case 'invite':
      return <Invite />
  }
}

const styles = themed(() => ({
  fill: { flex: 1 },
  message: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: '#0B7A4B',
    borderRadius: 18,
    boxShadow: '0px 4px 14px #00001A40',
    flexDirection: 'row',
    gap: 10,
    marginHorizontal: 20,
    paddingHorizontal: 16,
    paddingVertical: 11,
    position: 'absolute',
  },
  bad: { backgroundColor: color.red },
  text: { color: color.white, flexShrink: 1, fontWeight: '600' },
}))
