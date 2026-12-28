import { useCallback, useState } from 'react'
import { places, serviceTypeNames, serviceTypes, sizeNames, sizes, speciesNames, workOf } from '@shared/contracts/pet-care'
import type { Place, ServicePrice, ServiceType } from '@shared/contracts/pet-care'
import { hoursSchema, ownedServiceSchema, serviceInputSchema } from '@shared/contracts/pet-care/partner'
import type { Hours, OpenTime, OwnedProviderDto, OwnedServiceDto } from '@shared/contracts/pet-care/partner'
import { ApiRequestError } from '@shared/contracts/http'
import { Clock, Plus, Scissors, CalendarX } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Heading, Input, Link, Loading, MenuRow, Page, Row, Strong, Tag, Text, Toggle, useSay } from '../../ui'
import { useBusy, useLoad } from '../../useLoad'
import { maskClock, maskDate, rupees, showDay, toCount, toDay, toPaise, today, weekdayName, weekdays } from './model'
import type { Weekday } from './model'
import { whyOf } from './why'

const sizeOptions = [['any', 'Every size'], ...sizes.map((size) => [size, sizeNames[size]] as const)] as const
const placeNames: Record<Place, string> = { center: 'At my place', home: 'At their home', van: 'With my van' }
const priceWords = ({ species, size, pricePaise, minutes }: ServicePrice) =>
  `${speciesNames[species]}, ${size === 'any' ? 'every size' : sizeNames[size].toLowerCase()}: ${rupees(pricePaise)}, ${minutes} min`

/** What customers can book, and when. */
export function Services({ path, onOpen, onHours }: { path: string; onOpen: (service?: OwnedServiceDto) => void; onHours: () => void }) {
  const load = useCallback(() => api(`${path}/services`, z.array(ownedServiceSchema)), [path])
  const { data: services, error, reload } = useLoad(load, 0, `${path}/services`)
  return (
    <>
      <Box><MenuRow icon={Clock} onPress={onHours} sub="When customers can book you" title="Opening hours" /></Box>
      <Heading>Services and prices</Heading>
      {!services && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {services?.length === 0 && <Empty icon={Scissors}>Add your first service. Without one, nobody can book you.</Empty>}
      {services?.map((service) => (
        <Box key={service.id} onPress={() => onOpen(service)}>
          <Row>
            <Fill><Strong>{service.name}</Strong></Fill>
            {!service.isActive && <Tag label="Switched off" />}
            {service.isAddOn && <Tag label="Extra" tone="info" />}
          </Row>
          {service.prices.map((price) => <Text key={`${price.species}/${price.size}`} size="caption" tone="muted">{priceWords(price)}</Text>)}
        </Box>
      ))}
      {services && <Button icon={Plus} label="Add a service" onPress={() => onOpen()} />}
    </>
  )
}

export function ServiceForm({ path, provider, service, onBack, onDone }: { path: string; provider: OwnedProviderDto; service?: OwnedServiceDto | undefined; onBack: () => void; onDone: () => void }) {
  const say = useSay()
  const types = serviceTypes.filter((type) => provider.works.includes(workOf[type]))
  const [type, setType] = useState<ServiceType | undefined>(service?.type)
  const [name, setName] = useState(service?.name ?? '')
  const [about, setAbout] = useState(service?.about ?? '')
  const [where, setWhere] = useState<Place[]>(service?.places ?? ['center'])
  const [isAddOn, setAddOn] = useState(service?.isAddOn ?? false)
  const [needsVaccination, setVaccination] = useState(service?.needsVaccination ?? false)
  const [isActive, setActive] = useState(service?.isActive ?? true)
  const [prices, setPrices] = useState<ServicePrice[]>(service?.prices ?? [])
  const [price, setPrice] = useState({ minutes: '30', price: '', size: 'any' as ServicePrice['size'], species: provider.species[0]! })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, run] = useBusy()
  const problem = (key: string) => (errors[key] ? <Text size="caption" tone="danger">{errors[key]}</Text> : null)
  const isTraining = type !== undefined && workOf[type] === 'training'
  const canGoOut = provider.homeRadiusKm > 0
  const placeOptions = places.filter((place) => place === 'center' || (canGoOut && (place === 'home' || (type && workOf[type] === 'grooming')))).map((place) => [place, placeNames[place]] as const)

  const addPrice = () => {
    const pricePaise = toPaise(price.price)
    const minutes = toCount(price.minutes)
    if (pricePaise === undefined || !minutes || minutes < 10 || minutes > 480) return setErrors({ prices: 'Enter a price in rupees, and 10 to 480 minutes.' })
    setErrors({})
    // The same animal and size again changes that price.
    setPrices((now) => [...now.filter(({ species, size }) => species !== price.species || size !== price.size), { minutes, pricePaise, size: price.size, species: price.species }])
    setPrice((now) => ({ ...now, price: '' }))
  }
  const save = () =>
    run(async () => {
      if (price.price.trim()) return setErrors({ prices: 'Tap "Add this price" first, or empty the price.' })
      const checked = serviceInputSchema.safeParse({ about, isActive, isAddOn: isAddOn && !isTraining, name, needsVaccination, places: where, prices, type })
      if (!checked.success) return setErrors(Object.fromEntries(checked.error.issues.map(({ path: [key], message }) => [String(key), key === 'type' ? 'Choose what it is.' : message])))
      try {
        await api(`${path}/services${service ? `/${service.id}` : ''}`, ownedServiceSchema, { body: checked.data, method: service ? 'PUT' : 'POST' })
        say('Saved.', 'success')
        onDone()
      } catch (e) {
        setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: whyOf(e) })
      }
    })
  const check = (label: string, words: string, value: boolean, onChange: (value: boolean) => void) => (
    <Row>
      <Fill><Strong>{label}</Strong><Text size="caption" tone="muted">{words}</Text></Fill>
      <Toggle label={label} onChange={onChange} value={value} />
    </Row>
  )
  return (
    <Page onBack={onBack} title={service ? service.name : 'New service'}>
      <Choices
        label="What it is"
        onPress={(next) => {
          // The name follows the kind until it was changed by hand.
          if (!name || (type && name === serviceTypeNames[type])) setName(serviceTypeNames[next])
          if (workOf[next] !== 'grooming') setWhere((now) => now.filter((place) => place !== 'van'))
          setType(next)
        }}
        options={types.map((one) => [one, serviceTypeNames[one]] as const)}
        value={type}
      />
      {problem('type')}
      {type === 'assessment' && <Text size="caption" tone="muted">Customers book this first. After it you write a plan for the pet.</Text>}
      {type === 'lesson' && <Text size="caption" tone="muted">Customers book lessons only with a plan that you wrote and they paid. The plan has its own price for all lessons, so the price here is only for you. The minutes are used for your calendar.</Text>}
      <Input error={errors.name} label="Name customers see" maxLength={80} onChangeText={setName} value={name} />
      <Input label="What is included (optional)" maxLength={400} multiline onChangeText={setAbout} value={about} />
      <Choices label="Where" onPress={(place) => setWhere((now) => (now.includes(place) ? now.filter((one) => one !== place) : [...now, place]))} options={placeOptions} value={where} />
      {!canGoOut && <Text size="caption" tone="muted">To visit homes, write in your details how far you go.</Text>}
      {problem('places')}

      <Heading>Prices</Heading>
      <Box>
        {prices.length === 0 && <Text tone="muted">Add a price for each animal. A size without its own price has the one for every size.</Text>}
        {prices.map((one) => (
          <Row key={`${one.species}/${one.size}`}>
            <Fill><Text>{priceWords(one)}</Text></Fill>
            <Link danger label="Remove" onPress={() => setPrices((now) => now.filter((other) => other !== one))} />
          </Row>
        ))}
      </Box>
      <Box>
        <Choices label="Animal" onPress={(species) => setPrice((now) => ({ ...now, species }))} options={provider.species.map((kind) => [kind, speciesNames[kind]] as const)} value={price.species} />
        <Choices label="Size" onPress={(size) => setPrice((now) => ({ ...now, size }))} options={sizeOptions} value={price.size} />
        <Row>
          <Fill><Input keyboardType="decimal-pad" label="Price (₹)" maxLength={8} onChangeText={(next) => setPrice((now) => ({ ...now, price: next }))} value={price.price} /></Fill>
          <Fill><Input keyboardType="number-pad" label="Minutes" maxLength={3} onChangeText={(next) => setPrice((now) => ({ ...now, minutes: next }))} value={price.minutes} /></Fill>
        </Row>
        {problem('prices')}
        <Button icon={Plus} label="Add this price" onPress={addPrice} tone="soft" />
      </Box>
      <Box>
        {!isTraining && check('Only as an extra', 'Booked together with another service, such as nail care with a bath.', isAddOn, setAddOn)}
        {check('Needs a valid vaccination', 'A pet without one cannot be booked.', needsVaccination, setVaccination)}
        {check('Customers can book it', 'Bookings you already have stay as they are.', isActive, setActive)}
      </Box>
      {problem('all')}
      <Button busy={busy} label="Save" onPress={() => void save()} />
    </Page>
  )
}

const allDays = weekdays.map(([id]) => id)
/** The whole week and the closed days, saved together. */
export function HoursPage({ path, provider, onBack }: { path: string; provider: OwnedProviderDto; onBack: () => void }) {
  const load = useCallback(() => api(`${path}/hours`, hoursSchema), [path])
  const { data, error, reload } = useLoad(load)
  if (!data) return <Page onBack={onBack} title="Opening hours">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  return <HoursForm onBack={onBack} path={path} provider={provider} saved={data} />
}

function HoursForm({ path, provider, saved, onBack }: { path: string; provider: OwnedProviderDto; saved: Hours; onBack: () => void }) {
  const say = useSay()
  const kinds: (readonly [OpenTime['kind'], string])[] = [
    ['center', 'My place'],
    ...(provider.homeRadiusKm > 0 ? [['home', 'Home visits'] as const] : []),
    ...(provider.emergencyPhone ? [['emergency', 'Emergencies'] as const] : []),
  ]
  const [kind, setKind] = useState<OpenTime['kind']>('center')
  const [week, setWeek] = useState(saved.week)
  const [closedDays, setClosedDays] = useState(saved.closedDays.filter((day) => day >= today()))
  const [days, setDays] = useState<Weekday[]>(allDays.slice(0, 6))
  const [from, setFrom] = useState('09:00')
  const [to, setTo] = useState('18:00')
  const [closed, setClosed] = useState('')
  const [error, setError] = useState('')
  const [busy, run] = useBusy()

  const change = (next: OpenTime[]) => {
    const checked = hoursSchema.shape.week.safeParse(next)
    setError(checked.success ? '' : (checked.error.issues[0]?.message ?? ''))
    if (checked.success) setWeek(next)
  }
  const addClosed = () => {
    const day = toDay(closed)
    if (!day || day < today()) return setError('Write a day that is still to come, as day/month/year.')
    setError('')
    setClosedDays((now) => [...new Set([...now, day])].sort())
    setClosed('')
  }
  const save = () =>
    run(async () => {
      try {
        await api(`${path}/hours`, hoursSchema, { body: { closedDays, week }, method: 'PUT' })
        say('Your hours are saved.', 'success')
        onBack()
      } catch (e) {
        setError(whyOf(e))
      }
    })
  const shown = week.filter((time) => time.kind === kind)
  return (
    <Page onBack={onBack} title="Opening hours">
      {kinds.length > 1 && <Choices label="Hours for" onPress={setKind} options={kinds} value={kind} />}
      {kind === 'emergency' && <Text tone="muted">In these hours customers find your emergency phone number first. Use 00:00 to 24:00 for the whole day.</Text>}
      <Box>
        {shown.length === 0 && <Text tone="muted">Closed all week. Add the first open time below.</Text>}
        {weekdays.map(([id]) => shown.filter(({ weekday }) => weekday === Number(id)).sort((a, b) => a.from.localeCompare(b.from)).map((time) => (
          <Row key={`${id}${time.from}`}>
            <Fill><Text>{weekdayName(time.weekday)}  {time.from} to {time.to}</Text></Fill>
            <Link danger label="Remove" onPress={() => setWeek((now) => now.filter((one) => one !== time))} />
          </Row>
        )))}
      </Box>
      <Box>
        <Choices label="Days" onPress={(day) => setDays((now) => (now.includes(day) ? now.filter((one) => one !== day) : [...now, day]))} options={weekdays} value={days} />
        <Row>
          <Fill><Input keyboardType="number-pad" label="From" maxLength={5} onChangeText={(next) => setFrom(maskClock(next))} value={from} /></Fill>
          <Fill><Input keyboardType="number-pad" label="To" maxLength={5} onChangeText={(next) => setTo(maskClock(next))} value={to} /></Fill>
        </Row>
        <Button disabled={days.length === 0} icon={Plus} label="Add this time" onPress={() => change([...week, ...days.map((day) => ({ from, kind, to, weekday: Number(day) }))])} tone="soft" />
      </Box>
      <Heading>Closed days</Heading>
      <Box>
        {closedDays.map((day) => (
          <Row key={day}>
            <Fill><Text>{showDay(day)}</Text></Fill>
            <Link danger label="Remove" onPress={() => setClosedDays((now) => now.filter((one) => one !== day))} />
          </Row>
        ))}
        <Input keyboardType="number-pad" label="A holiday or a day off" maxLength={10} onChangeText={(next) => setClosed(maskDate(next))} placeholder="DD/MM/YYYY" value={closed} />
        <Button disabled={!closed} icon={CalendarX} label="Close on this day" onPress={addClosed} tone="soft" />
      </Box>
      {error !== '' && <Text tone="danger">{error}</Text>}
      <Button busy={busy} label="Save" onPress={() => void save()} />
    </Page>
  )
}
