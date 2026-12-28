import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { BackHandler } from 'react-native'
import { ownedVenueSchema } from '@shared/contracts/fitness/partner'
import type { OwnedVenueDto } from '@shared/contracts/fitness/partner'
import { CalendarDays, DoorOpen, House, Menu, Users } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Choices, Failed, Loading, Page, Strong, Tabs, Text, Toasts } from '../../ui'
import { useLoad } from '../../useLoad'
import { Classes, ClassForm, ClassPage } from './Classes'
import { ClosuresPage } from './Closures'
import { DayPassesPage } from './DayPasses'
import { Door } from './Door'
import { Home } from './Home'
import { MemberPage } from './Member'
import { Members } from './Members'
import { EarningsPage, More, PlansPage, ReviewsPage } from './More'
import type { MorePage } from './More'
import { VenueForm } from './VenueForm'

const listSchema = z.array(ownedVenueSchema)
const fetchMine = () => api('/fitness/partner/venues', listSchema)
const tabs = [['home', 'Home', House], ['classes', 'Classes', CalendarDays], ['door', 'Check in', DoorOpen], ['members', 'Members', Users], ['more', 'More', Menu]] as const
type Tab = (typeof tabs)[number][0]
/** A page over the tabs. */
type Sheet = { name: 'class' | 'member'; id: string } | { name: 'new-class' } | { name: MorePage }

/** Fitness & Sports (M07) for the owner of a gym or studio. */
export function FitnessPartner(props: { user: { phone: string; name: string }; onLogout: () => void }) {
  return (
    <Toasts>
      <Owner {...props} />
    </Toasts>
  )
}

/** Finds the owner's gym and shows what fits where it stands: the form, the wait for approval, or the gym. */
function Owner({ user, onLogout }: { user: { phone: string; name: string }; onLogout: () => void }) {
  const { data: venues, error, reload } = useLoad(fetchMine, 60_000)
  const [venueId, setVenueId] = useState<string>()
  const [tab, setTab] = useState<Tab>('home')
  const [sheet, setSheet] = useState<Sheet>()
  const close = useCallback(() => setSheet(undefined), [])

  useEffect(() => {
    if (!sheet) return
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      close()
      return true
    })
    return () => button.remove()
  }, [sheet, close])

  const account = (
    <Box>
      <Strong>Your login</Strong>
      <Text tone="muted">+91 {user.phone}</Text>
      <Button label="Log out" onPress={onLogout} />
    </Box>
  )
  if (!venues) {
    return (
      <Page title="Infinity Vendor">
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
        {error && account}
      </Page>
    )
  }

  const saved = async (id: string) => {
    await reload()
    setVenueId(id)
    close()
  }
  const form = { onDone: saved, ownerName: user.name, phone: user.phone }
  const venue = venues.find(({ id }) => id === venueId) ?? venues[0]
  if (!venue) return <VenueForm {...form}>{account}</VenueForm>
  const switcher = venues.length > 1 && (
    <Choices label="Gym or studio" onPress={setVenueId} options={venues.map(({ id, name }) => [id, name] as const)} value={venue.id} />
  )

  if (sheet?.name === 'new-venue') return <VenueForm {...form} onBack={close} />
  if (sheet?.name === 'details') return <VenueForm {...form} onBack={close} venue={venue} />
  if (sheet?.name === 'plans') return <PlansPage onBack={close} venue={venue} />

  // Never open yet. One that an admin switched off stays approved, so its members and bookings are still reached.
  if (venue.approvalStatus !== 'approved') {
    const isRejected = venue.approvalStatus === 'rejected'
    return (
      <Page onRefresh={reload} title={venue.name}>
        {switcher}
        <Box alert={isRejected}>
          <Strong>{isRejected ? 'Not approved' : 'Application received'}</Strong>
          <Text tone="muted">
            {isRejected
              ? `${venue.rejectionReason} Change the details to send it again.`
              : 'We are reviewing your gym. Customers can join and book once an admin approves it.'}
          </Text>
        </Box>
        <Button label="Add your plans while you wait" onPress={() => setSheet({ name: 'plans' })} />
        <Button label="Change the details" onPress={() => setSheet({ name: 'details' })} tone="soft" />
        <Button label="Check again" onPress={() => void reload()} tone="soft" />
        {account}
      </Page>
    )
  }

  if (sheet?.name === 'class') return <ClassPage id={sheet.id} key={sheet.id} onBack={close} venue={venue} />
  if (sheet?.name === 'member') return <MemberPage id={sheet.id} key={sheet.id} onBack={close} venue={venue} />
  if (sheet?.name === 'closures') return <ClosuresPage onBack={close} venue={venue} />
  if (sheet?.name === 'new-class') return <ClassForm onBack={close} onDone={close} venue={venue} />
  if (sheet?.name === 'day-passes') return <DayPassesPage onBack={close} venue={venue} />
  if (sheet?.name === 'earnings') return <EarningsPage onBack={close} venue={venue} />
  if (sheet?.name === 'reviews') return <ReviewsPage onBack={close} venue={venue} />

  return (
    <Page
      bar={<Tabs onChange={setTab} tabs={tabs} value={tab} />}
      key={`${tab}-${venue.id}`}
      title={tab === 'home' ? venue.name : tabs.find(([id]) => id === tab)![1]}
    >
      {!venue.isActive && <Text tone="danger">An admin has switched this gym off. Customers cannot see it.</Text>}
      <Shown onSheet={setSheet} onTab={setTab} tab={tab} venue={venue}>
        {switcher}
        {account}
      </Shown>
    </Page>
  )
}

function Shown({ tab, venue, onTab, onSheet, children }: {
  tab: Tab
  venue: OwnedVenueDto
  onTab: (tab: Tab) => void
  onSheet: (sheet: Sheet) => void
  children: ReactNode
}) {
  const openClass = (id: string) => onSheet({ id, name: 'class' })
  if (tab === 'home') return <Home onClass={openClass} onDoor={() => onTab('door')} onMembers={() => onTab('members')} venue={venue} />
  if (tab === 'classes') return <Classes onAdd={() => onSheet({ name: 'new-class' })} onOpen={openClass} venue={venue} />
  if (tab === 'door') return <Door venue={venue} />
  if (tab === 'members') return <Members onOpen={(id) => onSheet({ id, name: 'member' })} venue={venue} />
  return <More onOpen={(name) => onSheet({ name })} venue={venue}>{children}</More>
}
