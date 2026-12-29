import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { bookableIds, garmentGroups, isMeasured, preferenceIds, preferenceNames, quantityText, rateSchema, serviceIds, services, unitNames } from '@shared/contracts/laundry'
import type { RateDto, ServiceId, Unit } from '@shared/contracts/laundry'
import { ownShopSchema, saveRateSchema, saveServicesSchema, saveShopSchema } from '@shared/contracts/laundry/partner'
import type { OwnShop, SaveShop } from '@shared/contracts/laundry/partner'
import { BadgeCheck, CircleDashed, Store } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { locate } from '../../location'
import type { Prefill } from '../../signup/model'
import { Box, Button, Card, Choices, Empty, Failed, Fill, Heading, Input, Link, Loading, MenuRow, Page, Row, Strong, Tag, Text, Toggle } from '../../ui'
import { useLoad } from '../../useLoad'
import { Form } from './Form'
import type { Field, Values } from './Form'
import { fromQuantity, inForm, rupees, starters, suggested, toPaise } from './model'
import { PhotoLine, useAct, useBack } from './parts'
import type { Shop } from './parts'

/* ---------- The shop itself, in four short pages ---------- */

export type ShopPart = 'about' | 'hours' | 'delivery' | 'extras'
export const partNames: Record<ShopPart, string> = { about: 'Shop details', delivery: 'Pickup, return and payment', extras: 'Wishes, express and rules', hours: 'Hours and capacity' }

/** What a new shop starts with. The owner sees and changes each of it before it is sent. */
const blank = {
  about: '', closeTime: '20:00', damagePolicy: '', daysOff: [], expressBps: 0, expressHours: 0, freeFromPaise: 0, gramsPerDay: 0, guessGrams: 5000, isEco: false, minimumPaise: 0, openTime: '09:00', ordersPerWindow: 6, photos: [], pickupBy: 'infinity',
  pickupPaise: 3000, preferences: [], radiusKm: 8, returnBy: 'infinity', returnPaise: 3000, takesCash: true, takesSelfDrop: true,
} satisfies Partial<SaveShop>
const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((name, day) => [String(day), name] as const)
const drivers = [['infinity', 'Infinity riders'], ['own', 'My own people'], ['counter', 'Nobody, only the counter']] as const

const fieldsOf: Record<ShopPart, readonly Field[]> = {
  about: [
    { key: 'name', label: 'Name of the shop' }, { key: 'ownerName', label: 'Name of the owner' }, { key: 'phone', kind: 'phone', label: 'Phone for customers and riders' }, { key: 'addressLine', label: 'Building and street' }, { key: 'area', label: 'Area (optional)' },
    { key: 'city', label: 'City' }, { key: 'state', label: 'State' }, { key: 'pincode', kind: 'phone', label: 'Pincode' }, { key: 'about', kind: 'long', label: 'About your shop (optional)' },
  ],
  delivery: [
    { key: 'pickupBy', kind: 'choice', label: 'Who collects from the customer?', options: drivers }, { key: 'returnBy', kind: 'choice', label: 'Who brings it back?', options: drivers },
    { key: 'takesSelfDrop', kind: 'toggle', label: 'Customers can come to the counter', note: 'They bring it, fetch it, or both.' }, { key: 'pickupPaise', kind: 'money', label: 'Pickup or visit fee (₹)' }, { key: 'returnPaise', kind: 'money', label: 'Return fee (₹)' },
    { key: 'freeFromPaise', kind: 'money', label: 'No fees from this amount (₹). 0: always a fee' }, { key: 'minimumPaise', kind: 'money', label: 'Smallest order (₹). 0: any' }, { key: 'takesCash', kind: 'toggle', label: 'Take cash', note: 'At the counter, at the door or after a visit.' },
  ],
  extras: [
    { key: 'expressHours', kind: 'count', label: 'Express: ready in how many hours? 0: no express' }, { key: 'expressBps', kind: 'percent', label: 'Express costs this much more (%)', note: 'A price with its own express price uses that one instead, never both.' },
    ...preferenceIds.map((id, i): Field => ({ key: `wish_${id}`, kind: 'maybe', label: `${preferenceNames[id]} (₹)`, ...(i ? {} : { note: 'What customers can ask for. 0: free. Empty: you do not offer it.' }) })), { key: 'isEco', kind: 'toggle', label: 'Eco-friendly detergents' },
    { key: 'damagePolicy', kind: 'long', label: 'What happens if something is damaged or lost?', note: 'Customers read this before they order.' },
  ],
  hours: [
    { key: 'openTime', kind: 'time', label: 'Opens at' }, { key: 'closeTime', kind: 'time', label: 'Closes at' }, { key: 'daysOff', kind: 'many', label: 'Closed every', options: days }, { key: 'radiusKm', kind: 'count', label: 'How far do you serve? (km)' },
    { key: 'ordersPerWindow', kind: 'count', label: 'Pickups and visits in two hours. 0: no limit' }, { key: 'gramsPerDay', kind: 'kilos', label: 'Kilos in one day. 0: no limit' },
    { key: 'guessGrams', kind: 'kilos', label: 'Kilos to keep free when a customer does not know the weight' },
  ],
}
const typed = (shop: OwnShop): Values => ({
  about: shop.about, addressLine: shop.addressLine, area: shop.area, city: shop.city, closeTime: shop.closeTime, damagePolicy: shop.damagePolicy, daysOff: shop.daysOff.map(String), expressBps: inForm(shop.expressBps), expressHours: String(shop.expressHours),
  freeFromPaise: inForm(shop.freeFromPaise), gramsPerDay: fromQuantity(shop.gramsPerDay), guessGrams: fromQuantity(shop.guessGrams), isEco: shop.isEco, minimumPaise: inForm(shop.minimumPaise), name: shop.name, openTime: shop.openTime,
  ordersPerWindow: String(shop.ordersPerWindow), ownerName: shop.ownerName, phone: shop.phone, pickupBy: shop.pickupBy, pickupPaise: inForm(shop.pickupPaise), pincode: shop.pincode, radiusKm: String(shop.radiusKm), returnBy: shop.returnBy,
  returnPaise: inForm(shop.returnPaise), state: shop.state, takesCash: shop.takesCash, takesSelfDrop: shop.takesSelfDrop, ...Object.fromEntries(shop.preferences.map(({ id, pricePaise }) => [`wish_${id}`, inForm(pricePaise)])),
})

/** One part of a shop. A new shop needs only the first part to be kept as a draft. */
export function ShopForm({ shop, part, prefill, user, onDone, onBack, children }: {
  shop?: OwnShop | undefined
  part: ShopPart
  prefill?: Prefill | undefined
  user: { name: string; phone: string }
  onDone: (shop: OwnShop) => Promise<unknown>
  onBack?: (() => void) | undefined
  children?: ReactNode
}) {
  const { act, busy } = useAct()
  const [location, setLocation] = useState(shop?.location)
  const [photos, setPhotos] = useState<string[]>(shop?.photos ?? [])
  useBack(onBack)
  const initial: Values = shop ? typed(shop) : {
    addressLine: prefill?.addressLine ?? '', city: prefill?.city ?? '', name: prefill?.businessName ?? '', ownerName: prefill?.ownerName ?? user.name, phone: user.phone, pincode: prefill?.pincode ?? '', state: prefill?.state ?? '',
  }
  /** The other parts stay as they are. The contract drops what is not asked, such as the rating. */
  const shape = (input: Record<string, unknown>) => {
    const { daysOff, ...rest } = input
    const wishes = preferenceIds.flatMap((id) => (typeof input[`wish_${id}`] === 'number' ? [{ id, pricePaise: input[`wish_${id}`] }] : []))
    return { ...blank, ...shop, ...rest, ...(Array.isArray(daysOff) ? { daysOff: daysOff.map(Number) } : {}), ...(part === 'extras' ? { preferences: wishes } : {}), location, photos }
  }
  return (
    <Form
      fields={fieldsOf[part]}
      initial={initial}
      intro={shop ? '' : 'Tell us about your shop. Everything is kept as a draft until you send it, and customers see it only after an admin has approved it.'}
      onBack={onBack}
      onSend={async (body) => onDone(await api(shop ? `/laundry/partner/shops/${shop.id}` : '/laundry/partner/shops', ownShopSchema, { body, method: shop ? 'PUT' : 'POST' }))}
      schema={saveShopSchema}
      shape={shape}
      submit={shop ? 'Save' : 'Save and go on'}
      title={shop ? partNames[part] : 'Your laundry business'}
    >
      {part === 'about' && (
        <>
          <Box>
            <Strong>{location ? 'Location saved' : 'Where is the shop?'}</Strong>
            <Text tone="muted">Be in the shop when you tap this. Riders are sent to this point.</Text>
            <Button busy={busy} label={location ? 'Update the location' : 'Use my current location'} onPress={() => void act(async () => setLocation(await locate()))} tone="soft" />
          </Box>
          <Box><Strong>Photos of the shop</Strong><PhotoLine label="Add a photo" onChange={setPhotos} photos={photos} /></Box>
        </>
      )}
      {children}
    </Form>
  )
}

/* ---------- Services ---------- */

const usualHours: Partial<Record<ServiceId, number>> = { alterations: 72, premium_care: 96, steam_ironing: 24, tailoring: 168, wedding_dress: 120 }
type Choice = { isOn: boolean; places: ('shop' | 'home')[]; hours: string }

/** The full catalogue of 16. One shop can offer any combination; an admin approves each service. */
export function ServicesPage({ shop, offers, onDone, onBack }: { shop: Shop; offers?: readonly string[] | undefined; onDone: (shop: OwnShop) => Promise<unknown>; onBack: () => void }) {
  const { act, busy } = useAct()
  useBack(onBack)
  const [chosen, setChosen] = useState<Record<ServiceId, Choice>>(() => {
    const first = shop.services.length ? [] : suggested(offers ?? [])
    return Object.fromEntries(serviceIds.map((id) => {
      const saved = shop.services.find(({ service }) => service === id)
      return [id, { hours: String(saved?.hours ?? usualHours[id] ?? 48), isOn: saved?.isOn ?? first.includes(id), places: saved?.places ?? services[id].places.slice(0, 1) }]
    })) as Record<ServiceId, Choice>
  })
  const set = (id: ServiceId, change: Partial<Choice>) => setChosen((now) => ({ ...now, [id]: { ...now[id], ...change } }))
  const all = (isOn: boolean) => setChosen((now) => Object.fromEntries(serviceIds.map((id) => [id, { ...now[id], isOn }])) as Record<ServiceId, Choice>)
  const on = serviceIds.filter((id) => chosen[id].isOn)
  const save = () =>
    void act(async () => {
      const checked = saveServicesSchema.safeParse({ services: on.map((id) => ({ hours: Number(chosen[id].hours || 0), places: chosen[id].places, service: id })) })
      if (!checked.success) throw new Error(on.length ? 'Enter how many hours each service takes, from 1 to 2160.' : 'Choose at least one service.')
      await onDone(await api(`${shop.path}/services`, ownShopSchema, { body: checked.data, method: 'PUT' }))
    })
  return (
    <Page bar={<Button busy={busy} label={`Save ${on.length} ${on.length === 1 ? 'service' : 'services'}`} onPress={save} />} onBack={onBack} title="What do you offer?">
      <Row><Link label="Select all" onPress={() => all(true)} /><Link label="Clear all" onPress={() => all(false)} /></Row>
      {serviceIds.map((id) => {
        const { hours, isOn, places } = chosen[id]
        const saved = shop.services.find(({ service }) => service === id)
        return (
          <Box key={id}>
            <Row>
              <Fill><Strong>{services[id].name}</Strong><Text size="caption" tone="muted">{services[id].text}</Text></Fill>
              {saved && saved.isOn && <Tag label={{ approved: 'Approved', pending: 'Waiting', rejected: 'Sent back' }[saved.approvalStatus]} tone={saved.approvalStatus === 'approved' ? 'success' : saved.approvalStatus === 'pending' ? 'warning' : 'danger'} />}
              <Toggle label={services[id].name} onChange={(value) => set(id, { isOn: value })} value={isOn} />
            </Row>
            {saved?.rejectionReason ? <Text tone="danger">{saved.rejectionReason}</Text> : null}
            {isOn && services[id].places.length > 1 && <Choices label="Where?" onPress={(place) => set(id, { places: places.includes(place) ? places.filter((one) => one !== place) : [...places, place] })} options={[['shop', 'In the shop'], ['home', "At the customer's home"]] as const} value={places} />}
            {isOn && services[id].places.length > 0 && <Input keyboardType="number-pad" label={places.includes('shop') ? 'Ready in how many hours?' : 'How many hours in advance?'} maxLength={4} onChangeText={(text) => set(id, { hours: text.replace(/\D/g, '') })} value={hours} />}
          </Box>
        )
      })}
      <Text size="caption" tone="muted">A service that you switch off takes no new orders. Orders and plans that you have already go on.</Text>
    </Page>
  )
}

/* ---------- Prices ---------- */

const ratesSchema = z.array(rateSchema)
const groupNames: Record<(typeof garmentGroups)[number], string> = { accessories: 'Accessories', any: 'Any', bedding: 'Bedding', children: 'Children', ethnic: 'Ethnic', footwear: 'Footwear', household: 'Household', men: 'Men', premium: 'Premium', winter: 'Winter', women: 'Women' }

export function RatesPage({ shop, onChanged, onBack }: { shop: Shop; onChanged: () => Promise<unknown>; onBack: () => void }) {
  const load = useCallback(() => api(`${shop.path}/rates`, ratesSchema), [shop.path])
  const { data, error, reload } = useLoad(load, 0, `laundry:rates:${shop.id}`)
  const on = shop.services.filter(({ isOn, service }) => isOn && bookableIds.includes(service)).map(({ service }) => service)
  const [service, setService] = useState<ServiceId | undefined>(on[0])
  const [editing, setEditing] = useState<RateDto | 'new' | 'list'>()
  const close = useCallback(() => setEditing(undefined), [])
  useBack(editing ? undefined : onBack)
  const done = async () => {
    await Promise.all([reload(), onChanged()])
    close()
  }
  if (service && editing === 'list') return <QuickList known={data ?? []} onBack={close} onDone={done} service={service} shop={shop} />
  if (service && editing) return <RateForm onBack={close} onDone={done} rate={editing === 'new' ? undefined : (editing as RateDto)} service={service} shop={shop} />
  const list = data?.filter((rate) => rate.service === service) ?? []
  return (
    <Page onBack={onBack} title="Your prices">
      {!on.length ? <Empty icon={Store}>Choose your services first.</Empty> : (
        <>
          <Choices inBar label="Service" onPress={setService} options={on.map((id) => [id, services[id].name] as const)} value={service} />
          {!data ? (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />) : (
            <>
              {list.map((rate) => (
                <Box key={rate.id} onPress={() => setEditing(rate)}>
                  <Row><Fill><Strong>{rate.name}</Strong><Text size="caption" tone="muted">{[groupNames[rate.group], rate.minimum > 0 && `at least ${quantityText(rate.minimum, rate.unit)}`, rate.expressPaise > 0 && `express ${rupees(rate.expressPaise)}`].filter(Boolean).join(' · ')}</Text></Fill>
                    {!rate.isActive && <Tag label="Off" />}<Strong>{rate.unit === 'quote' ? 'After inspection' : `${rupees(rate.pricePaise)} / ${unitNames[rate.unit]}`}</Strong></Row>
                </Box>
              ))}
              {!list.length && <Text tone="muted">No price for this service yet. Customers see it only when it has one.</Text>}
              {shop.may('manage') && (
                <>
                  <Button label="Fill in a usual list" onPress={() => setEditing('list')} tone={list.length ? 'soft' : 'primary'} />
                  <Button label="Add one price" onPress={() => setEditing('new')} tone="soft" />
                </>
              )}
              <Text size="caption" tone="muted">A new price counts for new orders only. Orders that were made before keep theirs.</Text>
            </>
          )}
        </>
      )}
    </Page>
  )
}

/** Usual names of a service with a line for each price. What stays empty is not added. */
function QuickList({ shop, service, known, onDone, onBack }: { shop: Shop; service: ServiceId; known: readonly RateDto[]; onDone: () => Promise<unknown>; onBack: () => void }) {
  const { act, busy } = useAct()
  useBack(onBack)
  const list = (starters[service] ?? []).filter(([name, unit]) => !known.some((rate) => rate.service === service && rate.name === name && rate.unit === unit))
  const [prices, setPrices] = useState<Record<string, string>>({})
  const save = () =>
    void act(async () => {
      const wanted = list.flatMap(([name, unit, group]): { group: string; name: string; pricePaise: number; service: ServiceId; unit: Unit }[] => {
        const text = (prices[`${name}|${unit}`] ?? '').trim()
        if (unit === 'quote') return text ? [{ group, name, pricePaise: 0, service, unit }] : []
        if (!text) return []
        const pricePaise = toPaise(text)
        if (!pricePaise) throw new Error(`${name}: enter an amount such as 79.`)
        return [{ group, name, pricePaise, service, unit }]
      })
      if (!wanted.length) throw new Error('Enter at least one price.')
      // One after the other, so the list keeps this order.
      for (const rate of wanted) await api(`${shop.path}/rates`, ratesSchema, { body: saveRateSchema.parse(rate), method: 'POST' })
      await onDone()
    }, 'Your prices are saved.')
  return (
    <Page bar={<Button busy={busy} label="Save the prices" onPress={save} />} onBack={onBack} title={services[service].name}>
      <Text tone="muted">Type your own price next to each line. Leave out what you do not do.</Text>
      {list.map(([name, unit]) => {
        const key = `${name}|${unit}`
        if (unit === 'quote') return <Row key={key}><Fill><Strong>{name}</Strong><Text size="caption" tone="muted">Price after you have seen it</Text></Fill><Toggle label={name} onChange={(isOn) => setPrices((now) => ({ ...now, [key]: isOn ? 'yes' : '' }))} value={prices[key] === 'yes'} /></Row>
        return <Input key={key} keyboardType="decimal-pad" label={`${name}, ₹ per ${unitNames[unit]}`} maxLength={8} onChangeText={(text) => setPrices((now) => ({ ...now, [key]: text }))} value={prices[key] ?? ''} />
      })}
      {!list.length && <Text tone="muted">You have a price for all of them. Add others with "Add one price".</Text>}
    </Page>
  )
}

function RateForm({ shop, service, rate, onDone, onBack }: { shop: Shop; service: ServiceId; rate: RateDto | undefined; onDone: () => Promise<unknown>; onBack: () => void }) {
  useBack(onBack)
  const units = services[service].units.map((unit) => [unit, unit === 'quote' ? 'Price after inspection' : `Per ${unitNames[unit]}`] as const)
  return (
    <Form
      fields={[
        { key: 'name', label: 'Name' }, { key: 'unit', kind: 'choice', label: 'How do you charge?', options: units }, { key: 'pricePaise', kind: 'money', label: 'Price (₹)', when: ({ unit }) => unit !== 'quote' },
        { key: 'expressPaise', kind: 'money', label: 'Express price (₹). 0: the usual surcharge', when: ({ unit }) => unit !== 'quote' }, { key: 'minimum', kind: 'kilos', label: 'Smallest amount that is charged. 0: none', when: ({ unit }) => isMeasured(unit as Unit) },
        { key: 'group', kind: 'choice', label: 'For', options: garmentGroups.map((id) => [id, groupNames[id]] as const) }, { key: 'isActive', kind: 'toggle', label: 'Customers can order it' },
      ]}
      initial={{ expressPaise: inForm(rate?.expressPaise ?? 0), group: rate?.group ?? 'any', isActive: rate?.isActive ?? true, minimum: fromQuantity(rate?.minimum ?? 0), name: rate?.name ?? '', pricePaise: rate ? inForm(rate.pricePaise) : '', unit: rate?.unit ?? services[service].units[0]! }}
      onBack={onBack}
      onSend={async (body) => {
        await api(`${shop.path}/rates${rate ? `/${rate.id}` : ''}`, ratesSchema, { body, method: rate ? 'PUT' : 'POST' })
        await onDone()
      }}
      schema={saveRateSchema}
      shape={(input) => ({ expressPaise: 0, minimum: 0, pricePaise: 0, ...input, service })}
      title={rate ? rate.name : 'A new price'}
    />
  )
}

/* ---------- From the draft to the approval ---------- */

type StepName = ShopPart | 'services' | 'rates' | 'plans'
/** What a new shop fills in, in any order. It is sent when nothing is missing. */
export function SetupPage({ shop, onOpen, onDone, onPapers, papers, children }: {
  shop: Shop
  onOpen: (page: StepName) => void
  onDone: (shop: OwnShop) => Promise<unknown>
  onPapers: () => void
  /** What the admin says about the papers of the sign-up. Empty when nothing is wrong. */
  papers: string
  children?: ReactNode
}) {
  const { act, busy } = useAct()
  const isSent = shop.approvalStatus === 'pending'
  const hasServices = shop.services.some(({ isOn }) => isOn)
  const isMissing = (word: string) => shop.missing.some((text) => text.includes(word))
  const steps: readonly (readonly [StepName, string, string, boolean])[] = [
    ['about', partNames.about, 'Name, address, location and photos', !isMissing('photo')], ['services', 'What do you offer?', hasServices ? `${shop.services.filter(({ isOn }) => isOn).length} services` : 'Choose from 16 services', hasServices],
    ['rates', 'How do you charge?', 'By weight, piece, area, hour or after inspection', hasServices && !isMissing('price')], ['hours', partNames.hours, `${shop.openTime} to ${shop.closeTime}, ${shop.radiusKm} km`, true],
    ['delivery', partNames.delivery, 'Who drives, the fees and cash', !isMissing('reach you')], ['extras', partNames.extras, 'Optional, but customers like it', true],
    ...(shop.services.some(({ isOn, service }) => isOn && service === 'subscription') ? [['plans', 'Monthly plans', 'Weight, pickups and price', !isMissing('plan')] as const] : []),
  ]
  return (
    <Page onRefresh={async () => onDone(await api(shop.path, ownShopSchema))} title={shop.name}>
      {isSent && <Box><Strong>We are checking your shop</Strong><Text tone="muted">You can still change everything. Customers see it as soon as it is approved.</Text></Box>}
      {shop.approvalStatus === 'rejected' && <Box alert><Strong>Please correct this and send it again</Strong><Text tone="danger">{shop.rejectionReason}</Text></Box>}
      {papers !== '' && <Box alert><Strong>Your papers need a correction</Strong><Text tone="danger">{papers}</Text><Button label="Correct them in My services" onPress={onPapers} /></Box>}
      <Card title={isSent ? 'Your shop' : 'Set up your shop'}>
        {steps.map(([id, title, sub, isDone]) => <MenuRow icon={isDone ? BadgeCheck : CircleDashed} key={id} onPress={() => onOpen(id)} sub={sub} title={title} />)}
      </Card>
      {shop.missing.length > 0 && <Box><Heading>Still missing</Heading>{shop.missing.map((text) => <Text key={text} tone="muted">{`• ${text}`}</Text>)}</Box>}
      {!isSent && shop.may('own') && <Button busy={busy} disabled={shop.missing.length > 0} label="Send it for approval" onPress={() => void act(async () => onDone(await api(`${shop.path}/submit`, ownShopSchema, { method: 'POST' })), 'Sent. We tell you as soon as it is approved.')} />}
      {children}
    </Page>
  )
}
