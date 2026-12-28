import { useCallback, useState } from 'react'
import { applicationSchema, openApplicationStates, ownedListingSchema } from '@shared/contracts/pet-care/adoption'
import type { ApplicationDto, ListingState, OwnedListingDto } from '@shared/contracts/pet-care/adoption'
import { HandHeart, PawPrint, Pencil, Plus } from 'lucide-react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Heading, Link, Loading, Page, Row, Segment, Strong, Tag, Text, Thumb, useNow, useSay } from '../../ui'
import { useBusy, useLoad } from '../../useLoad'
import { ApplicationPage } from './AdoptionCase'
import { ListingForm } from './AdoptionForm'
import { animalLine, applicationWords, honestWords, listingState } from './AdoptionParts'
import { useRoutes } from './features'
import type { PartnerFeatureProps } from './features'
import { rupees, showDay, showTime, timeLeft } from './model'
import { Line, Photos } from './parts'
import { whyOf } from './why'

const listingsSchema = z.array(ownedListingSchema)
const applicationsSchema = z.array(applicationSchema)
type Route = { name: 'first' } | { name: 'listing' | 'application'; id: string } | { name: 'form'; id?: string }

/** The animals of a shelter and the people who want to give them a home. */
export function AdoptionWork({ path, startId, onBack, onChanged }: PartnerFeatureProps) {
  const { page, open, back } = useRoutes<Route>(startId ? { id: startId, name: 'application' } : { name: 'first' }, onBack)
  const [tab, setTab] = useState<'applications' | 'animals'>('applications')
  const load = useCallback(async () => {
    const [listings, applications] = await Promise.all([api(`${path}/adoption/listings`, listingsSchema), api(`${path}/adoption/applications`, applicationsSchema)])
    return { applications, listings }
  }, [path])
  const { data, error, reload } = useLoad(load, 15_000)
  const refresh = useCallback(() => Promise.all([reload(), onChanged()]), [onChanged, reload])
  const openApplication = (id: string) => open({ id, name: 'application' })

  if (page.name === 'application') return <ApplicationPage id={page.id} onBack={back} onChanged={refresh} path={path} />
  const title = page.name === 'first' ? 'Adoption' : 'Animal'
  if (!data) return <Page onBack={back} title={title}>{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const { listings, applications } = data
  if (page.name !== 'first') {
    const listing = listings.find(({ id }) => id === page.id)
    if (page.name === 'form') return <ListingForm listing={listing} onBack={back} onDone={() => void refresh().then(back)} path={path} />
    if (!listing) return <Page onBack={back} title={title}><Empty icon={PawPrint}>This animal is not in your list.</Empty></Page>
    return (
      <ListingPage applications={applications.filter(({ listingId }) => listingId === listing.id)} listing={listing} onBack={back} onChanged={refresh} onEdit={() => open({ id: listing.id, name: 'form' })} onOpen={openApplication} path={path} />
    )
  }
  return (
    <Page onBack={back} onRefresh={reload} title={title}>
      <Segment onChange={setTab} options={[['applications', 'Applications', applications.filter(({ status }) => status === 'submitted').length], ['animals', 'Animals']] as const} value={tab} />
      {error && <Text tone="danger">{error}</Text>}
      {tab === 'applications' ? <Applications applications={applications} onOpen={openApplication} /> : <Animals listings={listings} onAdd={() => open({ name: 'form' })} onOpen={(id) => open({ id, name: 'listing' })} />}
    </Page>
  )
}

const isOpen = ({ status }: ApplicationDto) => (openApplicationStates as readonly string[]).includes(status)
const isGoingBack = ({ comeback }: ApplicationDto) => comeback !== null && !comeback.returnedAt
/** A home that was found still needs the shelter: photos to answer, a report that is late, an animal that comes back. */
const needsLook = (one: ApplicationDto) => isOpen(one) || isGoingBack(one) || (one.status === 'adopted' && !one.comeback && one.followUps.some(({ isLate, sentAt, answeredAt }) => isLate || (sentAt && !answeredAt)))

const filters = [['now', 'To do'], ['homes', 'Found a home'], ['ended', 'Ended']] as const
const emptyWords = { ended: 'Applications that were rejected or withdrawn show here.', homes: 'Animals that found a home show here.', now: 'No application waits. Customers can apply once our team has looked at your animal.' }
function Applications({ applications, onOpen }: { applications: ApplicationDto[]; onOpen: (id: string) => void }) {
  const [filter, setFilter] = useState<keyof typeof emptyWords>('now')
  const shown = applications.filter((one) => (filter === 'now' ? needsLook(one) : filter === 'homes' ? one.status === 'adopted' : ['rejected', 'withdrawn'].includes(one.status)))
  // The first who asked is the first in the list. That is an order, not a judgement.
  if (filter === 'now') shown.reverse()
  return (
    <>
      <Choices label="Show" onPress={setFilter} options={filters} value={filter} />
      {shown.length === 0 && <Empty icon={HandHeart}>{emptyWords[filter]}</Empty>}
      {shown.map((one) => <ApplicationCard application={one} key={one.id} onPress={() => onOpen(one.id)} />)}
    </>
  )
}

function ApplicationCard({ application: one, onPress }: { application: ApplicationDto; onPress: () => void }) {
  const now = useNow()
  const [label, tone] = isGoingBack(one) ? (['Comes back', 'danger'] as const) : applicationWords[one.status]
  const photosCame = one.followUps.some(({ sentAt, answeredAt }) => sentAt && !answeredAt)
  return (
    <Box alert={one.status === 'submitted' || isGoingBack(one)} onPress={onPress}>
      <Row><Fill><Strong>{one.applicant.fullName}</Strong></Fill><Tag label={label} tone={tone} /></Row>
      <Text>For {one.animal.name}</Text>
      <Text size="caption" tone="muted">{one.applicant.age} years, {one.applicant.city} · {showTime(one.createdAt)}</Text>
      {one.status === 'submitted' && <Text size="caption" tone="danger">{one.isAnswerLate ? 'Your answer is late. Our team has been told.' : `Answer it: ${timeLeft(one.answerBy, now)}`}</Text>}
      {one.status === 'meeting' && one.meeting && <Text size="caption">{one.meeting.answer === 'other_time' ? 'Asks for another time' : showTime(one.meeting.at)}</Text>}
      {one.status === 'approved' && <Text size="caption">{one.agreement?.signedAt ? 'Signed. Agree on a day to hand over.' : 'Waits for the signature'}</Text>}
      {one.status === 'adopted' && !one.comeback && photosCame && <Text size="caption">New photos came in</Text>}
      {one.status === 'adopted' && !one.comeback && one.followUps.some(({ isLate }) => isLate) && <Text size="caption" tone="danger">The photos after the adoption are late. Please call.</Text>}
    </Box>
  )
}

const ended: readonly ListingState[] = ['adopted', 'removed']
function Animals({ listings, onAdd, onOpen }: { listings: OwnedListingDto[]; onAdd: () => void; onOpen: (id: string) => void }) {
  const [isPast, setPast] = useState(false)
  const shown = listings.filter(({ status }) => ended.includes(status) === isPast)
  return (
    <>
      <Button icon={Plus} label="Add an animal" onPress={onAdd} />
      <Choices label="Show" onPress={(value) => setPast(value === 'past')} options={[['now', 'Looking for a home'], ['past', 'Ended']] as const} value={isPast ? 'past' : 'now'} />
      {shown.length === 0 && <Empty icon={PawPrint}>{isPast ? 'Animals that found a home show here.' : 'No animals yet. Add the first one. Our team looks at it before customers see it.'}</Empty>}
      {shown.map((one) => {
        const animal = (one.live ?? one.next?.animal)!
        const [label, tone] = listingState(one)
        return (
          <Box alert={one.waiting > 0} key={one.id} onPress={() => onOpen(one.id)}>
            <Row>
              <Thumb icon={PawPrint} image={photoUrl(animal.photos[0]!)} size={56} />
              <Fill><Strong>{animal.name}</Strong><Text size="caption" tone="muted">{animalLine(animal)}</Text></Fill>
            </Row>
            <Row><Tag label={label} tone={tone} />{one.status === 'open' && one.next && <Tag label={one.next.state === 'refused' ? 'Change refused' : 'Change waits'} tone={one.next.state === 'refused' ? 'warning' : 'info'} />}</Row>
            {one.open > 0 && <Text size="caption">{one.open === 1 ? '1 application goes on' : `${one.open} applications go on`}{one.waiting > 0 ? `, ${one.waiting} without an answer` : ''}</Text>}
          </Box>
        )
      })}
    </>
  )
}

const eventWords: Record<string, string> = {
  review: 'Sent to our team', reviewed: 'Our team approved it', refused: 'Our team asked for a correction', open: 'Open for applications', reserved: 'Reserved', closed: 'Closed', hidden: 'Hidden after reports', checked: 'Our team looked at the reports',
  removed: 'Taken away by our team', adopted: 'Adopted', return_asked: 'The adopter asked to give it back', returned: 'Back at your shelter',
}

function ListingPage({ listing, applications, path, onBack, onChanged, onEdit, onOpen }: {
  listing: OwnedListingDto; applications: ApplicationDto[]; path: string; onBack: () => void; onChanged: () => Promise<unknown>; onEdit: () => void; onOpen: (id: string) => void
}) {
  const [busy, run] = useBusy()
  const [isClosing, setClosing] = useState(false)
  const say = useSay()
  const { status, next, live, isReserved, hasApproved } = listing
  const animal = (next?.animal ?? live)!
  const [label, tone] = listingState(listing)
  const turn = (to: 'open' | 'reserved' | 'closed') =>
    void run(async () => {
      try {
        await api(`${path}/adoption/listings/${listing.id}/switch`, ownedListingSchema, { body: { to }, method: 'POST' })
        setClosing(false)
        await onChanged()
      } catch (e) {
        say(whyOf(e))
      }
    })
  const canSwitch = !hasApproved && (status === 'open' || status === 'closed')
  return (
    <Page onBack={onBack} onRefresh={async () => void (await onChanged())} title={animal.name}>
      <Box alert={next?.state === 'refused' || listing.isHidden}>
        <Row><Fill><Strong>{animalLine(animal)}</Strong></Fill><Tag label={label} tone={tone} /></Row>
        {listing.removeReason !== '' && <Text tone="danger">{listing.removeReason}</Text>}
        {listing.isHidden && <Text>Several people reported this animal. Customers do not see it until our team has looked. We call you.</Text>}
        {next?.state === 'refused' && <Text tone="danger">Our team wrote: {next.reason}</Text>}
        {next?.state === 'review' && <Text>{live && status !== 'draft' ? 'Your change waits for our team. Until then customers see the version from before.' : 'Our team looks at it. Then customers can see it.'}</Text>}
        {next?.state === 'draft' && <Text>{animal.name} is back with you. Check what you wrote, add what you learned, and send it to our team again.</Text>}
        {!ended.includes(status) && <Button icon={Pencil} label={next?.state === 'draft' ? 'Check and send' : 'Change'} onPress={onEdit} tone={next && next.state !== 'review' ? 'primary' : 'soft'} />}
        {hasApproved && status === 'open' && <Text tone="muted">Someone is approved, so nobody else can apply now.</Text>}
        {canSwitch && status === 'open' && <Button busy={busy} label={isReserved ? 'Open for applications again' : 'Reserve: no new applications'} onPress={() => turn(isReserved ? 'open' : 'reserved')} tone="soft" />}
        {canSwitch && status === 'closed' && <Button busy={busy} label="Open it again" onPress={() => turn('open')} tone="soft" />}
        {canSwitch && status === 'open' && !isClosing && <Link danger label="Close this listing" onPress={() => setClosing(true)} />}
        {canSwitch && isClosing && status === 'open' && (
          <>
            <Text>{listing.open > 0 ? 'Everyone who applied gets a kind message that it has ended.' : 'Customers do not see it any more. You can open it again.'}</Text>
            <Button busy={busy} label="Close it" onPress={() => turn('closed')} tone="danger" />
            <Link label="Keep it" onPress={() => setClosing(false)} />
          </>
        )}
      </Box>
      {applications.length > 0 && <Heading>Applications</Heading>}
      {applications.map((one) => <ApplicationCard application={one} key={one.id} onPress={() => onOpen(one.id)} />)}
      <Box>
        <Photos photos={animal.photos} />
        <Line name="Vaccinated" value={honestWords[animal.vaccinated]} />
        {animal.vaccinations.map((one) => <Line key={`${one.title}${one.happenedOn}`} name={one.title} value={`until ${showDay(one.validUntil)}`} />)}
        <Line name="Neutered" value={honestWords[animal.neutered]} />
        <Line name="Good with children" value={honestWords[animal.goodWithChildren]} />
        <Line name="Good with dogs" value={honestWords[animal.goodWithDogs]} />
        <Line name="Good with cats" value={honestWords[animal.goodWithCats]} />
        {animal.illnesses ? <Text>Illnesses: {animal.illnesses}</Text> : null}
        {animal.specialNeeds ? <Text>Special needs: {animal.specialNeeds}</Text> : null}
        <Text>{animal.story}</Text>
        {animal.feePaise > 0 && <Line name="Fee" value={rupees(animal.feePaise)} />}
        {animal.feeWhy ? <Text size="caption" tone="muted">{animal.feeWhy}</Text> : null}
      </Box>
      <Heading>History</Heading>
      <Box>
        {listing.events.map((event) => <Line key={`${event.at}${event.to}`} name={eventWords[event.to] ?? event.to} value={showTime(event.at)} />)}
      </Box>
    </Page>
  )
}
