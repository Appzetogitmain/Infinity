import { useCallback, useState } from 'react'
import { ApiRequestError } from '@shared/contracts/http'
import { speciesNames } from '@shared/contracts/pet-care'
import type { OwnedProviderDto } from '@shared/contracts/pet-care/partner'
import { sittingKinds, sittingOfferSchema, sittingSchema, sittingServiceInputSchema, sittingServiceSchema } from '@shared/contracts/pet-care/sitting'
import type { SittingDto, SittingKind, SittingOffer, SittingServiceDto } from '@shared/contracts/pet-care/sitting'
import { HousePlus, Plus } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Heading, Input, Loading, MenuRow, Page, Row, Strong, Tag, Text, useNow, useSay } from '../../ui'
import { useBusy, useLoad } from '../../useLoad'
import { SittingPage, countWords, sittingLabel, visitTime } from './SittingPage'
import { useRoutes } from './features'
import type { PartnerFeatureProps } from './features'
import { inForm, maskClock, rupees, showTime, stayTone, timeLeft, toCount, toPaise } from './model'
import { Check, Line } from './parts'
import { whyOf } from './why'

const sittingsSchema = z.array(sittingSchema)
const offersSchema = z.array(sittingOfferSchema)
const servicesSchema = z.array(sittingServiceSchema)
type Route = { name: 'start'; id: string } | { name: 'home' } | { name: 'sitting'; id: string } | { name: 'services' } | { name: 'form'; service?: SittingServiceDto }

/** Pet sitting (M08-F11) for the sitter: requests, visits, taking over from someone, and what is offered. */
export function SittingWork({ path, provider, startId, onBack, onChanged }: PartnerFeatureProps) {
  const { page, open, back } = useRoutes<Route>(startId ? { id: startId, name: 'start' } : { name: 'home' }, onBack)
  const loadOffers = useCallback(() => api(`${path}/sitting-offers`, offersSchema), [path])
  const offers = useLoad(loadOffers, 20_000)
  const home = <Home offers={offers.data ?? []} onBack={back} onChanged={() => Promise.all([offers.reload(), onChanged()])} onOpen={open} path={path} />
  switch (page.name) {
    case 'home':
      return home
    case 'start':
      // A tap on a piece of work brings the id of a sitting, or of an offer to take one over.
      if (!offers.data && !offers.error) return <Page onBack={back} title="Sitting"><Loading /></Page>
      return offers.data?.some(({ id }) => id === page.id) ? home : <SittingPage id={page.id} onBack={back} onChanged={onChanged} path={path} />
    case 'sitting':
      return <SittingPage id={page.id} onBack={back} onChanged={onChanged} path={path} />
    case 'services':
      return <Services onBack={back} onOpen={(service) => open(service ? { name: 'form', service } : { name: 'form' })} path={path} />
    case 'form':
      return <ServiceForm onBack={back} path={path} provider={provider} service={page.service} />
  }
}

const filters = [['open', 'Open'], ['past', 'Past']] as const
const isOver = ({ status, isMine }: SittingDto) => !isMine || ['completed', 'declined', 'cancelled'].includes(status)
function Home({ path, offers, onBack, onOpen, onChanged }: { path: string; offers: SittingOffer[]; onBack: () => void; onOpen: (route: Route) => void; onChanged: () => Promise<unknown> }) {
  const load = useCallback(() => Promise.all([api(`${path}/sittings`, sittingsSchema), api(`${path}/sitting-services`, servicesSchema)]), [path])
  const { data, error, reload } = useLoad(load, 20_000, `${path}/sittings`)
  const [filter, setFilter] = useState<'open' | 'past'>('open')
  const now = useNow()
  if (!data) return <Page onBack={onBack} title="Sitting">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const [sittings, services] = data
  const active = services.filter(({ isActive }) => isActive).length
  const shown = sittings.filter((one) => isOver(one) === (filter === 'past'))
  if (filter === 'open') shown.sort((a, b) => a.startsAt.localeCompare(b.startsAt))
  return (
    <Page onBack={onBack} onRefresh={reload} title="Sitting">
      {offers.map((offer) => <OfferBox key={offer.id} now={now} offer={offer} onDone={() => Promise.all([reload(), onChanged()])} path={path} />)}
      <MenuRow icon={HousePlus} onPress={() => onOpen({ name: 'services' })} sub={active ? `${active} shown to owners` : 'Add your first one, so that owners find you'} title="What you offer" />
      <Choices label="Sittings" onPress={setFilter} options={filters} value={filter} />
      {error ? <Text tone="danger">{error}</Text> : null}
      {!shown.length && <Empty icon={HousePlus}>{filter === 'open' ? 'No sittings now. New requests show here.' : 'Finished sittings show here.'}</Empty>}
      {shown.map((one) => (
        <Box alert={one.status === 'requested' || one.status === 'emergency' || one.visits.some(({ isLate }) => isLate)} key={one.id} onPress={() => onOpen({ id: one.id, name: 'sitting' })}>
          <Row>
            <Fill><Strong>{one.pets.map(({ name }) => name).join(' and ')}, {countWords(one.visits.length, one.kind)}</Strong></Fill>
            <Tag label={one.isMine ? sittingLabel(one.status) : 'Handed over'} tone={one.isMine ? stayTone(one.status) : 'neutral'} />
          </Row>
          <Text>From {showTime(one.startsAt)}</Text>
          <Text size="caption" tone="muted">{one.customer.name || 'Customer'} · {one.area}, {one.distanceKm} km · {rupees(one.earnPaise)} for you</Text>
          {one.replyBy && <Text size="caption" tone="danger">Answer it: {timeLeft(one.replyBy, now)}</Text>}
        </Box>
      ))}
    </Page>
  )
}

/** Another sitter cannot go on. Only what is needed to say yes or no is shown. */
function OfferBox({ path, offer, now, onDone }: { path: string; offer: SittingOffer; now: number; onDone: () => Promise<unknown> }) {
  const [busy, run] = useBusy()
  const say = useSay()
  const answer = (step: 'accept' | 'decline') => void run(async () => {
    try {
      await api(`${path}/sitting-offers/${offer.id}/${step}`, offersSchema, { body: {}, method: 'POST' })
    } catch (e) {
      say(whyOf(e))
    }
    await onDone()
  })
  return (
    <Box alert={offer.status === 'asked'}>
      <Strong>Can you take over a sitting?</Strong>
      <Text>{countWords(offer.visits.length, offer.kind)} in {offer.area}, {offer.distanceKm} km from you</Text>
      {offer.visits.map((visit) => <Text key={visit.from} size="caption" tone="muted">{visitTime(visit)}</Text>)}
      <Text>{offer.pets.map(({ species, breed }) => breed || speciesNames[species]).join(', ')} · {offer.tasks} {offer.tasks === 1 ? 'task' : 'tasks'} at each visit</Text>
      <Line name="You get, after commission" strong value={rupees(offer.earnPaise)} />
      {offer.status === 'asked' ? (
        <>
          <Text size="caption" tone="danger">{timeLeft(offer.endsAt, now)}</Text>
          <Button busy={busy} label="Yes, I can" onPress={() => answer('accept')} />
        </>
      ) : <Text>You said yes. The owner now has to agree. Then you see the address and all that you need.</Text>}
      <Button busy={busy} label={offer.status === 'asked' ? 'No' : 'I cannot after all'} onPress={() => answer('decline')} tone="soft" />
    </Box>
  )
}

/* ---------- What the sitter offers ---------- */

const kindNames: Record<SittingKind, string> = { visit: 'Short visits', day: 'Whole days', overnight: 'Nights' }
const kindOptions = sittingKinds.map((kind) => [kind, kindNames[kind]] as const)
function Services({ path, onBack, onOpen }: { path: string; onBack: () => void; onOpen: (service?: SittingServiceDto) => void }) {
  const load = useCallback(() => api(`${path}/sitting-services`, servicesSchema), [path])
  const { data, error, reload } = useLoad(load)
  return (
    <Page onBack={onBack} onRefresh={reload} title="What you offer">
      {!data ? error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading /> : (
        <>
          {!data.length && <Empty icon={HousePlus}>Add short visits, whole days or nights with your price. Owners find you with them.</Empty>}
          {data.map((service) => (
            <Box key={service.id} onPress={() => onOpen(service)}>
              <Row><Fill><Strong>{service.name}</Strong></Fill><Tag label={service.isActive ? 'Shown' : 'Hidden'} tone={service.isActive ? 'success' : 'neutral'} /></Row>
              <Text>{kindNames[service.kind]}, {service.kind === 'visit' ? `${service.minutes} minutes` : `${service.from} to ${service.to}`}</Text>
              <Text size="caption" tone="muted">{rupees(service.pricePaise)}{service.maxPets > 1 ? `, ${rupees(service.extraPetPaise)} for each other pet` : ''}</Text>
            </Box>
          ))}
          <Button icon={Plus} label="Add" onPress={() => onOpen()} />
        </>
      )}
    </Page>
  )
}

function ServiceForm({ path, provider, service, onBack }: { path: string; provider: OwnedProviderDto; service: SittingServiceDto | undefined; onBack: () => void }) {
  const say = useSay()
  const [kind, setKind] = useState<SittingKind>(service?.kind ?? 'visit')
  const [values, setValues] = useState({
    about: service?.about ?? '', extraPetPaise: inForm(service?.extraPetPaise ?? 0), from: service?.from ?? '09:00', maxPets: String(service?.maxPets ?? 2), minutes: String(service?.minutes ?? 45),
    name: service?.name ?? '', pricePaise: service ? inForm(service.pricePaise) : '', to: service?.to ?? '19:00',
  })
  const [animals, setAnimals] = useState(service?.species ?? provider.species)
  const [isActive, setActive] = useState(service?.isActive ?? true)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, run] = useBusy()
  const field = (name: keyof typeof values, label: string, more: Partial<Parameters<typeof Input>[0]> = {}) => (
    <Input label={label} value={values[name]} {...more} onChangeText={(next) => {
      setValues((now) => ({ ...now, [name]: name === 'from' || name === 'to' ? maskClock(next) : next }))
      setErrors((now) => ({ ...now, [name]: '', all: '' }))
    }} {...(errors[name] ? { error: errors[name] } : {})} />
  )
  const choose = (next: SittingKind) => {
    setKind(next)
    if (next !== 'visit') setValues((now) => ({ ...now, ...(next === 'day' ? { from: '09:00', to: '19:00' } : { from: '20:00', to: '08:00' }) }))
  }
  const save = () => run(async () => {
    const checked = sittingServiceInputSchema.safeParse({
      about: values.about, extraPetPaise: toPaise(values.extraPetPaise), from: values.from, isActive, kind, maxPets: toCount(values.maxPets), minutes: kind === 'visit' ? toCount(values.minutes) : null,
      name: values.name, pricePaise: toPaise(values.pricePaise), species: animals, to: values.to,
    })
    if (!checked.success) {
      const wrong = Object.fromEntries([...checked.error.issues].reverse().map(({ path: [name], message }) => [String(name), message]))
      return setErrors({
        ...wrong, ...(toPaise(values.pricePaise) ? {} : { pricePaise: 'Enter a price in rupees, such as 400.' }), ...(toPaise(values.extraPetPaise) === undefined ? { extraPetPaise: 'Enter rupees. 0 if it costs nothing.' } : {}),
        ...(toCount(values.maxPets) === undefined ? { maxPets: 'Enter a number, at least 1.' } : {}), ...(kind === 'visit' && toCount(values.minutes) === undefined ? { minutes: 'Enter the minutes, such as 45.' } : {}),
        all: 'Please correct the fields above.',
      })
    }
    try {
      await api(`${path}/sitting-services${service ? `/${service.id}` : ''}`, sittingServiceSchema, { body: checked.data, method: service ? 'PUT' : 'POST' })
      say('Saved.', 'success')
      onBack()
    } catch (e) {
      setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: whyOf(e) })
    }
  })
  return (
    <Page onBack={onBack} title={service?.name ?? 'New offer'}>
      <Choices label="What do you do?" onPress={choose} options={kindOptions} value={kind} />
      {field('name', 'Name owners see', { maxLength: 80, placeholder: kind === 'visit' ? 'Drop-in visit' : kind === 'day' ? 'A day at your home' : 'A night at your home' })}
      {field('about', 'What you do (optional)', { maxLength: 500, multiline: true })}
      <Choices label="Animals" onPress={(one) => {
        setAnimals((now) => (now.includes(one) ? now.filter((other) => other !== one) : [...now, one]))
        setErrors((now) => ({ ...now, all: '', species: '' }))
      }} options={provider.species.map((one) => [one, speciesNames[one]] as const)} value={animals} />
      {errors.species ? <Text size="caption" tone="danger">{errors.species}</Text> : null}
      {kind === 'visit' ? field('minutes', 'Minutes of one visit', { keyboardType: 'number-pad', maxLength: 3 }) : (
        <Row>
          <Fill>{field('from', 'From', { keyboardType: 'number-pad', maxLength: 5 })}</Fill>
          <Fill>{field('to', kind === 'overnight' ? 'Until, next morning' : 'Until', { keyboardType: 'number-pad', maxLength: 5 })}</Fill>
        </Row>
      )}
      <Row>
        <Fill>{field('pricePaise', kind === 'visit' ? 'Price of a visit (₹)' : kind === 'day' ? 'Price of a day (₹)' : 'Price of a night (₹)', { keyboardType: 'decimal-pad', maxLength: 8 })}</Fill>
        <Fill>{field('extraPetPaise', 'Each other pet (₹)', { keyboardType: 'decimal-pad', maxLength: 8 })}</Fill>
      </Row>
      {field('maxPets', 'Pets at most', { keyboardType: 'number-pad', maxLength: 2 })}
      <Heading>For owners</Heading>
      <Box>
        <Check label="Show it to owners" onChange={setActive} value={isActive} />
        <Text size="caption" tone="muted">Owners find you within {provider.homeRadiusKm} km. You can change this in your profile. Sittings you already have keep their price.</Text>
      </Box>
      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}
      <Button busy={busy} label="Save" onPress={() => void save()} />
    </Page>
  )
}
