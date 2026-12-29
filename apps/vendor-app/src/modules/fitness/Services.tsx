import { Fragment, useCallback, useState } from 'react'
import { cardIds, cardNames, dashboardFor, groupOf, serviceIds, serviceNames, setupInputSchema, setupSchema, suggestedServices } from '@shared/contracts/fitness/services'
import type { CardId, ServiceId, SetupDto, TabId } from '@shared/contracts/fitness/services'
import type { OwnedVenueDto } from '@shared/contracts/fitness/partner'
import { Square, SquareCheckBig } from 'lucide-react-native'
import { api } from '../../api'
import { Box, Button, Choices, Fill, Heading, Input, Link, MenuRow, Page, Row, Strong, Tag, Text, Toggle, useSay } from '../../ui'
import { messageOf, useBusy, useLoad } from '../../useLoad'
import { inForm, plural, toCount, toPaise } from './model'

export const tabNames: Record<TabId, string> = {
  home: 'Home', classes: 'Classes', calendar: 'Calendar', door: 'Check-in', sessions: 'Sessions', members: 'Members', clients: 'Clients', bookings: 'Bookings', more: 'More',
}
/** A few words beside each choice, so the owner knows what it brings. */
const brings: Record<ReturnType<typeof groupOf>, string> = {
  membership: 'Plans, members, renewals and check-in', classes: 'Timetable, batches, class lists and waitlist', appointments: 'Trainers, requests, sessions, clients and packages', courts: 'Courts by the hour, prices and offline bookings',
}
const stateOf = ({ isOn, approvalStatus, missing }: SetupDto['services'][number]) =>
  !isOn ? (['Switched off', 'neutral'] as const)
    : approvalStatus === 'rejected' ? (['Changes needed', 'danger'] as const)
      : approvalStatus === 'pending' ? (['Waits for approval', 'warning'] as const)
        : missing ? (['Set it up', 'info'] as const) : (['Customers can see it', 'success'] as const)

/** What the sign-up calls it → the services here. */
const fromOffers: Record<string, readonly ServiceId[]> = {
  'Fitness classes': ['group_fitness'], Gym: ['gym_membership'], Nutrition: ['weight_management'], 'Personal training': ['personal_training'], 'Sports coaching': ['sports_coaching'],
  'Sports ground': ['sports_facility'], Swimming: ['swimming'], Yoga: ['yoga'], Zumba: ['zumba'],
}
const isLive = ({ isOn, approvalStatus }: SetupDto['services'][number]) => isOn && approvalStatus !== 'rejected'
export const liveServices = (setup: SetupDto) => setup.services.filter(isLive).map(({ service }) => service)

export function useSetup(venueId: string | undefined) {
  const load = useCallback(async () => (venueId ? api(`/fitness/partner/venues/${venueId}/setup`, setupSchema) : null), [venueId])
  return useLoad(load, 60_000)
}

/**
 * "Manage services" of an approved business: a switch for each of the 16. An approved service is on or off at once. A new
 * one goes to an admin first.
 */
export function ManageServices({ venue, setup, onBack, onChanged, onMore }: {
  venue: OwnedVenueDto
  setup: SetupDto
  onBack: () => void
  onChanged: () => Promise<unknown>
  /** Where the owner works, and what stands on Home. */
  onMore: () => void
}) {
  const say = useSay()
  const [busy, run] = useBusy()
  const [asked, setAsked] = useState<ServiceId>()
  const flip = (service: ServiceId, isOn: boolean) =>
    run(async () => {
      setAsked(undefined)
      const before = setup.services.find((one) => one.service === service)
      try {
        await api(`/fitness/partner/venues/${venue.id}/services/${service}`, setupSchema, { body: { isOn }, method: 'PUT' })
        await onChanged()
        say(!isOn ? `${serviceNames[service]} is off.` : before?.approvalStatus === 'approved' ? `${serviceNames[service]} is on.` : `${serviceNames[service]} was sent for verification.`, 'success')
      } catch (e) {
        say(messageOf(e))
      }
    })
  const line = (id: ServiceId) => {
    const saved = setup.services.find(({ service }) => service === id)
    const isOn = saved !== undefined && isLive(saved)
    const isRefused = saved?.approvalStatus === 'rejected'
    const [label, tone] = saved && (saved.isOn || isRefused) ? stateOf({ ...saved, isOn: true }) : [undefined, undefined]
    const note = isRefused ? `${saved.rejectionReason} Switch it on to send it again.` : isOn ? saved.missing : saved?.approvalStatus === 'approved' ? 'Off. Approved, so it comes back at once.' : brings[groupOf(id)]
    return (
      <Fragment key={id}>
        <Row>
          <Fill>
            <Strong>{serviceNames[id]}</Strong>
            {note !== '' && <Text size="caption" tone={isRefused ? 'danger' : 'muted'}>{note}</Text>}
          </Fill>
          {label && <Tag label={label} tone={tone} />}
          {/* Off is asked first: customers can no longer book it. */}
          <Toggle disabled={busy} label={serviceNames[id]} onChange={(next) => (next ? void flip(id, true) : setAsked(id))} value={isOn} />
        </Row>
        {isRefused && saved.isOn && <Link label="I do not offer this" onPress={() => void flip(id, false)} />}
        {asked === id && (
          <Box alert>
            <Text>New sales of {serviceNames[id]} stop at once. Bookings, memberships and money stay, and you can switch it on again.</Text>
            <Button busy={busy} label="Switch off" onPress={() => void flip(id, false)} />
            <Link label="Keep it on" onPress={() => setAsked(undefined)} />
          </Box>
        )}
      </Fragment>
    )
  }
  return (
    <Page onBack={onBack} title="Manage services">
      <Text tone="muted">Switch on what you offer. A new service goes to our team for verification. Customers see it once it is approved and set up.</Text>
      <Box>{serviceIds.map(line)}</Box>
      <Button label="Workplace and Home" onPress={onMore} tone="soft" />
    </Page>
  )
}

/** Which of the 16 services the business offers, as the onboarding. Later it also sets where the owner works and what stands on Home. */
export function ServicesPage({ venue, setup, offers = [], onlyPlace = false, onBack, onSaved }: {
  venue: OwnedVenueDto
  setup: SetupDto
  /** What the owner ticked at the sign-up. */
  offers?: readonly string[] | undefined
  /** The services have their own switches by then, so only the place and Home are asked. */
  onlyPlace?: boolean
  onBack?: () => void
  onSaved: () => Promise<unknown>
}) {
  const isNew = setup.services.length === 0
  const [step, setStep] = useState<'services' | 'preview'>('services')
  // The kind of business only suggests something. Everything can be chosen.
  const ticked = offers.flatMap((offer) => fromOffers[offer] ?? [])
  const [chosen, setChosen] = useState<ServiceId[]>(isNew ? (ticked.length ? ticked : [...suggestedServices[venue.venueType]]) : liveServices(setup))
  const [workplace, setWorkplace] = useState(setup.workplace)
  const [km, setKm] = useState(String(setup.travelKm || ''))
  const [fee, setFee] = useState(setup.travelFeePaise ? inForm(setup.travelFeePaise) : '')
  const [cards, setCards] = useState<CardId[]>(setup.cards)
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const hasAll = chosen.length === serviceIds.length
  const needsHome = chosen.includes('home_training')
  const place = needsHome && workplace === 'venue' ? 'both' : workplace
  const flip = (id: ServiceId) => setChosen((now) => (now.includes(id) ? now.filter((one) => one !== id) : [...now, id]))
  const input = () => setupInputSchema.safeParse({ cards, services: chosen, travelFeePaise: toPaise(fee.trim() || '0'), travelKm: place === 'venue' ? 0 : toCount(km.trim() || '0'), workplace: place })
  const next = () => {
    const checked = input()
    setError(checked.success ? '' : checked.error.issues[0]!.message)
    if (checked.success) setStep('preview')
  }
  const save = () =>
    run(async () => {
      const checked = input()
      if (!checked.success) return setError(checked.error.issues[0]!.message)
      try {
        await api(`/fitness/partner/venues/${venue.id}/setup`, setupSchema, { body: checked.data, method: 'PUT' })
        await onSaved()
      } catch (e) {
        setError(messageOf(e))
      }
    })
  const switchedOff = setup.services.filter(({ service, isOn }) => isOn && !chosen.includes(service))

  if (step === 'preview') {
    const usual = dashboardFor(chosen).cards
    const order = cards.length ? cards.filter((id) => usual.includes(id)) : usual
    const { tabs, actions } = dashboardFor(chosen, 'owner', order)
    const up = (id: CardId) => {
      const at = order.indexOf(id)
      setCards(order.map((one, i) => (i === at - 1 ? id : i === at ? order[at - 1]! : one)))
    }
    return (
      <Page onBack={() => setStep('services')} title="Your dashboard">
        <Text tone="muted">This follows from your services. You can change it later under More, Manage services.</Text>
        <Box>
          <Strong>Tabs at the bottom</Strong>
          <Text>{tabs.map((id) => tabNames[id]).join('  ·  ')}</Text>
        </Box>
        <Heading>What stands first on Home</Heading>
        <Box>
          {order.map((id, i) => (
            <Row key={id}>
              <Fill>
                <Strong>{cardNames[id]}</Strong>
              </Fill>
              {i > 0 && <Link label="Move up" onPress={() => up(id)} />}
              {id !== 'requests' && <Link danger label="Hide" onPress={() => setCards(order.filter((one) => one !== id))} />}
            </Row>
          ))}
        </Box>
        {usual.length > order.length && (
          <Choices label="Hidden. Tap to show it again" onPress={(id) => setCards([...order, id])} options={cardIds.filter((id) => usual.includes(id) && !order.includes(id)).map((id) => [id, cardNames[id]] as const)} value={undefined} />
        )}
        <Text size="caption" tone="muted">{plural(actions.length, 'quick action')} on Home fit these services.</Text>
        {switchedOff.length > 0 && (
          <Box alert>
            <Strong>{plural(switchedOff.length, 'service')} will be switched off</Strong>
            <Text tone="muted">{switchedOff.map(({ service }) => serviceNames[service]).join(', ')}. New sales stop at once. Bookings, memberships, money and history stay, and you can switch it on again.</Text>
          </Box>
        )}
        {error !== '' && <Text tone="danger">{error}</Text>}
        <Button busy={busy} label={isNew ? 'Submit' : 'Save'} onPress={() => void save()} />
      </Page>
    )
  }

  return (
    <Page onBack={onBack} title={onlyPlace ? 'Workplace and Home' : isNew ? 'Which services do you provide?' : 'Your services'}>
      {!onlyPlace && (
        <>
          <Text tone="muted">Choose as many as you like.{isNew ? ticked.length ? ' We ticked what you told us at the sign-up.' : ' We ticked what is usual for your kind of business.' : ''}</Text>
          <Box>
            <MenuRow
              icon={hasAll ? SquareCheckBig : Square}
              onPress={() => setChosen(hasAll ? [] : [...serviceIds])}
              sub={`${chosen.length} of ${serviceIds.length} chosen`}
              title={hasAll ? 'Deselect all' : 'Select all'}
            />
          </Box>
          <Box>
            {serviceIds.map((id) => {
              const saved = setup.services.find(({ service }) => service === id)
              const isOn = chosen.includes(id)
              return (
                <Fragment key={id}>
                  <MenuRow icon={isOn ? SquareCheckBig : Square} onPress={() => flip(id)} sub={brings[groupOf(id)]} title={serviceNames[id]} />
                  {saved && isOn && (
                    <Row>
                      <Tag label={stateOf(saved)[0]} tone={stateOf(saved)[1]} />
                      {(saved.rejectionReason || saved.missing) !== '' && (
                        <Fill>
                          <Text size="caption" tone={saved.rejectionReason ? 'danger' : 'muted'}>{saved.rejectionReason || saved.missing}</Text>
                        </Fill>
                      )}
                    </Row>
                  )}
                </Fragment>
              )
            })}
          </Box>
        </>
      )}
      <Choices label="Where do you work?" onPress={setWorkplace} options={[['venue', 'At my place'], ['home', "At the customer's home"], ['both', 'Both']]} value={place} />
      {place !== 'venue' && (
        <>
          <Input keyboardType="number-pad" label="How far do you travel? (km)" maxLength={3} onChangeText={setKm} value={km} />
          <Input keyboardType="decimal-pad" label="Travel fee for each visit (₹). 0 is none." maxLength={7} onChangeText={setFee} value={fee} />
        </>
      )}
      {!onlyPlace && <Text size="caption" tone="muted">A new service is shown to customers once it is set up and an admin approved it.</Text>}
      {error !== '' && <Text tone="danger">{error}</Text>}
      <Button disabled={!chosen.length} label="See my dashboard" onPress={next} />
    </Page>
  )
}
