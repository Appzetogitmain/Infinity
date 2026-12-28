import { useCallback, useEffect, useState } from 'react'
import { ApiRequestError } from '@shared/contracts/http'
import { farmAnimalNames, farmAnimals, farmServiceInputSchema, farmServiceKinds, farmServiceNames, farmServiceSchema, farmVisitSchema } from '@shared/contracts/pet-care/livestock'
import type { FarmAnimal, FarmServiceDto, FarmServiceKind, FarmVisitDto } from '@shared/contracts/pet-care/livestock'
import { Map, Plus, Stethoscope, Tractor } from 'lucide-react-native'
import { Linking } from 'react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Heading, Input, Loading, MenuRow, Page, Row, Strong, Tag, Text, useNow, useSay } from '../../ui'
import { useBusy, useLoad } from '../../useLoad'
import { keepVisits, keptVisits, sendNow, useWaiting } from './LivestockQueue'
import { FarmVisitPage, farmWords, herdWords, whenWords } from './LivestockVisit'
import { useRoutes } from './features'
import type { PartnerFeatureProps } from './features'
import { mapLink, routeOf } from './livestockFarm'
import { inForm, isOpen, registrationWarning, rupees, timeLeft, toCount, toPaise, today, toneOf } from './model'
import { Check } from './parts'
import { whyOf } from './why'

const visitsSchema = z.array(farmVisitSchema)
const servicesSchema = z.array(farmServiceSchema)
type Route = { name: 'list' | 'services' } | { name: 'visit'; id: string } | { name: 'service'; service?: FarmServiceDto }

/** Farm visits (M08-F15) for a registered vet: requests, the way of today, treatments and prices. */
export function LivestockWork({ path, provider, startId, onBack, onChanged }: PartnerFeatureProps) {
  const { page, open, back } = useRoutes<Route>(startId ? { id: startId, name: 'visit' } : { name: 'list' }, onBack)
  const load = useCallback(async () => {
    const visits = await api(`${path}/farm-visits`, visitsSchema)
    void keepVisits(path, visits)
    return visits
  }, [path])
  const { data, error, reload } = useLoad(load, 20_000, `${path}/farm-visits`)
  /** From the phone, until the server answers. At a farm it may never do. */
  const [kept, setKept] = useState<FarmVisitDto[]>()
  useEffect(() => void keptVisits(path).then(setKept), [path])
  const visits = data ?? kept
  const changed = () => Promise.all([reload(), onChanged()])

  switch (page.name) {
    case 'visit':
      return <FarmVisitPage id={page.id} known={visits?.find(({ id }) => id === page.id)} onBack={back} onChanged={changed} path={path} provider={provider} />
    case 'services':
      return <Services onBack={back} onOpen={(service) => open(service ? { name: 'service', service } : { name: 'service' })} path={path} />
    case 'service':
      return <ServiceForm onBack={back} path={path} service={page.service} />
    default:
      return (
        <Page onBack={onBack} onRefresh={reload} title="Farm visits">
          <Visits error={error} isOld={!data && kept !== undefined} onOpen={(id) => open({ id, name: 'visit' })} onRetry={() => void reload()} onSent={changed} onServices={() => open({ name: 'services' })} path={path} provider={provider} visits={visits} />
        </Page>
      )
  }
}

function Visits({ visits, error, isOld, path, provider, onOpen, onServices, onRetry, onSent }: Pick<PartnerFeatureProps, 'path' | 'provider'> & {
  visits: FarmVisitDto[] | undefined
  error: string | undefined
  isOld: boolean
  onOpen: (id: string) => void
  onServices: () => void
  onRetry: () => void
  onSent: () => Promise<unknown>
}) {
  const [isPast, setPast] = useState(false)
  const waiting = useWaiting(`${path}/farm-visits`)
  const now = useNow()
  const say = useSay()
  const [busy, run] = useBusy()
  const day = today()
  const list = visits ?? []
  const requests = list.filter(({ status }) => status === 'requested').sort((a, b) => Number(b.isUrgent) - Number(a.isUrgent) || (a.replyBy ?? '').localeCompare(b.replyBy ?? ''))
  const accepted = list.filter(({ status }) => status !== 'requested' && isOpen(status)).sort((a, b) => (a.startsAt ?? '').localeCompare(b.startsAt ?? ''))
  const isDue = ({ startsAt }: FarmVisitDto) => startsAt !== null && today(new Date(startsAt)) <= day
  const stops = accepted.filter(({ status }) => status === 'confirmed').flatMap((visit) => (visit.address && isDue(visit) ? [{ place: visit.address.location, visit }] : []))
  const route = routeOf(provider.location, stops)
  const here = accepted.filter(({ status }) => status !== 'confirmed')
  const later = accepted.filter((visit) => visit.status === 'confirmed' && !isDue(visit))
  const past = list.filter(({ status }) => !isOpen(status))
  const warning = registrationWarning(provider)
  const card = (visit: FarmVisitDto, place?: string) => <VisitCard isWaiting={waiting.some(({ at }) => at.endsWith(visit.id))} key={visit.id} now={now} onPress={() => onOpen(visit.id)} place={place} visit={visit} />
  const send = () => void run(async () => {
    await sendNow().catch((e: unknown) => say(whyOf(e)))
    await onSent()
  })
  return (
    <>
      <Box><MenuRow icon={Stethoscope} onPress={onServices} sub="What you do, for which animals, and the price" title="Services and prices" /></Box>
      {warning ? <Box alert><Text tone="danger">{warning}</Text><Text>Without a valid registration no treatment can be saved.</Text></Box> : null}
      {waiting.length > 0 && (
        <Box alert>
          <Strong>{waiting.length === 1 ? '1 note waits to be sent' : `${waiting.length} notes wait to be sent`}</Strong>
          <Text>They are safe on this phone and go out by themselves when there is network. Do not log out before that.</Text>
          <Button busy={busy} label="Send now" onPress={send} tone="soft" />
        </Box>
      )}
      <Choices label="Show" onPress={(value) => setPast(value === 'past')} options={[['now', 'Now and coming'], ['past', 'Past']] as const} value={isPast ? 'past' : 'now'} />
      {visits && error ? <Text tone="danger">{error}</Text> : null}
      {isOld && <Text tone="muted">No network. These are the visits this phone saw last.</Text>}
      {!visits && (error ? <Failed error={error} onRetry={onRetry} /> : <Loading />)}
      {isPast ? (
        <>
          {visits && past.length === 0 && <Empty icon={Tractor}>Finished visits show here.</Empty>}
          {past.map((visit) => card(visit))}
        </>
      ) : (
        <>
          {visits && requests.length + accepted.length === 0 && <Empty icon={Tractor}>No farm visits yet. Add a service with its price, so that owners can find you.</Empty>}
          {requests.length > 0 && <Heading>New requests</Heading>}
          {requests.map((visit) => card(visit))}
          {here.length > 0 && <Heading>You are there</Heading>}
          {here.map((visit) => card(visit))}
          {route.length > 0 && <Heading>Today, on a short way</Heading>}
          {route.length > 1 && <Text tone="muted">Always on to the nearest farm, from your address. Look at the times you promised too.</Text>}
          {route.map(({ visit }, i) => card(visit, `Stop ${i + 1}`))}
          {route.length > 0 && <Button icon={Map} label="Show the whole way" onPress={() => void Linking.openURL(mapLink(provider.location, route.map(({ place }) => place))).catch(() => say('This phone cannot open it.'))} tone="soft" />}
          {later.length > 0 && <Heading>Later</Heading>}
          {later.map((visit) => card(visit))}
        </>
      )}
    </>
  )
}

function VisitCard({ visit, place, now, isWaiting, onPress }: { visit: FarmVisitDto; place: string | undefined; now: number; isWaiting: boolean; onPress: () => void }) {
  const isNew = visit.status === 'requested'
  return (
    <Box alert={isNew} onPress={onPress}>
      <Row>
        <Fill><Strong>{place ? `${place}: ` : ''}{herdWords(visit.herd)}</Strong></Fill>
        {isNew && visit.isUrgent ? <Tag label="Urgent" tone="danger" /> : <Tag label={farmWords[visit.status]} tone={toneOf(visit.status)} />}
      </Row>
      <Text>{farmServiceNames[visit.kind]} · {whenWords(visit)}</Text>
      <Text tone="muted">{[visit.herd.farmName, visit.city, `${visit.distanceKm} km`].filter(Boolean).join(' · ')}</Text>
      {visit.isOutbreak && isOpen(visit.status) && <Text tone="danger">Several animals fell ill or died</Text>}
      {visit.replyBy && <Text tone="danger">{timeLeft(visit.replyBy, now)} to answer</Text>}
      {isWaiting && <Tag label="Waiting to be sent" tone="warning" />}
    </Box>
  )
}

/* ---------- What the vet offers ---------- */

function Services({ path, onBack, onOpen }: { path: string; onBack: () => void; onOpen: (service?: FarmServiceDto) => void }) {
  const load = useCallback(() => api(`${path}/farm-services`, servicesSchema), [path])
  const { data, error, reload } = useLoad(load)
  return (
    <Page onBack={onBack} onRefresh={reload} title="Services and prices">
      <Text tone="muted">Owners see these with the whole price for their animals and the way to them. How far you go is the travel distance in your business details.</Text>
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data?.length === 0 && <Empty icon={Stethoscope}>Add your first service. Without one, nobody can ask for a visit.</Empty>}
      {data?.map((service) => (
        <Box key={service.id} onPress={() => onOpen(service)}>
          <Row><Fill><Strong>{farmServiceNames[service.kind]}</Strong></Fill>{!service.isActive && <Tag label="Switched off" />}</Row>
          <Text>{rupees(service.visitFeePaise)} a visit{service.perAnimalPaise > 0 ? `, ${rupees(service.perAnimalPaise)} an animal` : ''}{service.travelPerKmPaise > 0 ? `, ${rupees(service.travelPerKmPaise)} a km${service.freeKm > 0 ? ` after ${service.freeKm} km` : ''}` : ''}</Text>
          <Text size="caption" tone="muted">{service.animals.map((one) => farmAnimalNames[one]).join(', ')} · {service.minutes} min</Text>
        </Box>
      ))}
      {data && <Button icon={Plus} label="Add a service" onPress={() => onOpen()} />}
    </Page>
  )
}

const kindOptions = farmServiceKinds.map((one) => [one, farmServiceNames[one]] as const)
const animalOptions = farmAnimals.map((one) => [one, farmAnimalNames[one]] as const)
const rupeeFields = { perAnimalPaise: 'perAnimal', travelPerKmPaise: 'perKm', visitFeePaise: 'visitFee' } as const

function ServiceForm({ path, service, onBack }: { path: string; service: FarmServiceDto | undefined; onBack: () => void }) {
  const say = useSay()
  const [values, setValues] = useState({
    about: service?.about ?? '', freeKm: String(service?.freeKm ?? 0), minutes: String(service?.minutes ?? 60), perAnimal: inForm(service?.perAnimalPaise ?? 0), perKm: inForm(service?.travelPerKmPaise ?? 0),
    visitFee: service ? inForm(service.visitFeePaise) : '',
  })
  const [kind, setKind] = useState<FarmServiceKind>(service?.kind ?? 'health_visit')
  const [animals, setAnimals] = useState<FarmAnimal[]>(service?.animals ?? [])
  const [isActive, setActive] = useState(service?.isActive ?? true)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, run] = useBusy()
  const corrected = (name: string) => setErrors((now) => ({ ...now, [name]: '', all: '' }))
  const field = (name: keyof typeof values, label: string, error: string, more: Partial<Parameters<typeof Input>[0]> = {}) => (
    <Input label={label} value={values[name]} {...more} error={errors[error]} onChangeText={(next) => {
      setValues((now) => ({ ...now, [name]: next }))
      corrected(error)
    }} />
  )
  const save = () => run(async () => {
    const checked = farmServiceInputSchema.safeParse({
      about: values.about, animals, freeKm: toCount(values.freeKm) ?? -1, isActive, kind, minutes: toCount(values.minutes) ?? 0,
      perAnimalPaise: toPaise(values.perAnimal) ?? -1, travelPerKmPaise: toPaise(values.perKm) ?? -1, visitFeePaise: toPaise(values.visitFee) ?? -1,
    })
    if (!checked.success) {
      const wrong = Object.fromEntries([...checked.error.issues].reverse().map(({ path: [key], message }) => [String(key), message]))
      const typed = Object.entries(rupeeFields).filter(([, name]) => toPaise(values[name]) === undefined).map(([key]) => [key, 'Enter rupees, such as 300. 0 if there is none.'])
      return setErrors({ ...wrong, ...Object.fromEntries(typed), ...(toCount(values.freeKm) === undefined ? { freeKm: 'Enter whole km. 0 if there are none.' } : {}), all: 'Please correct the fields above.' })
    }
    try {
      await api(`${path}/farm-services${service ? `/${service.id}` : ''}`, farmServiceSchema, { body: checked.data, method: service ? 'PUT' : 'POST' })
      say('Saved.', 'success')
      onBack()
    } catch (e) {
      setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: whyOf(e) })
    }
  })
  const rupeeInput = { keyboardType: 'decimal-pad', maxLength: 8 } as const
  return (
    <Page onBack={onBack} title={service ? farmServiceNames[service.kind] : 'New service'}>
      <Choices label="What you do" onPress={setKind} options={kindOptions} value={kind} />
      <Choices label="Animals" onPress={(one) => {
        setAnimals((now) => (now.includes(one) ? now.filter((other) => other !== one) : [...now, one]))
        corrected('animals')
      }} options={animalOptions} value={animals} />
      {errors.animals ? <Text size="caption" tone="danger">{errors.animals}</Text> : null}
      {field('about', 'What it includes (optional)', 'about', { maxLength: 400, multiline: true })}
      {field('visitFee', 'Visit fee (₹)', 'visitFeePaise', rupeeInput)}
      {field('perAnimal', 'For each animal (₹), 0 if the visit fee is for all', 'perAnimalPaise', rupeeInput)}
      {field('perKm', 'Travel fee for each km (₹), 0 if it is free', 'travelPerKmPaise', rupeeInput)}
      {field('freeKm', 'Km without a travel fee', 'freeKm', { keyboardType: 'number-pad', maxLength: 3 })}
      <Text size="caption" tone="muted">The distance is measured in a straight line from your address, and each started km counts.</Text>
      {field('minutes', 'How long a visit takes, in minutes', 'minutes', { keyboardType: 'number-pad', maxLength: 3 })}
      <Check label="Owners can ask for it" onChange={setActive} value={isActive} />
      <Text size="caption" tone="muted">This is for care only. Animals are not bought or sold here.</Text>
      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}
      <Button busy={busy} label="Save" onPress={() => void save()} />
    </Page>
  )
}
