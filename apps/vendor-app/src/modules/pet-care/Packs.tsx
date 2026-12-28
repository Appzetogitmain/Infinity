import { useCallback, useState } from 'react'
import { ApiRequestError } from '@shared/contracts/http'
import { packOfferInputSchema, packOfferSchema, packSchema } from '@shared/contracts/pet-care/packs'
import type { PackDto, PackEntryKind, PackKind, PackOffer, PackState } from '@shared/contracts/pet-care/packs'
import { spaceSchema } from '@shared/contracts/pet-care/stays'
import { Phone, Plus, Ticket } from 'lucide-react-native'
import { Linking } from 'react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Heading, Input, Link, Loading, Page, Row, Strong, Tag, Text, Toggle, useSay } from '../../ui'
import { useBusy, useLoad } from '../../useLoad'
import { useRoutes } from './features'
import type { PartnerFeatureProps } from './features'
import { inForm, rupees, showDay, showTime, toCount, toPaise } from './model'
import { Line, WordsSheet } from './parts'
import { whyOf } from './why'

const stateWords: Record<PackState, { label: string; tone: 'neutral' | 'success' | 'warning' | 'danger' }> = {
  awaiting_payment: { label: 'Not paid yet', tone: 'warning' }, active: { label: 'Active', tone: 'success' }, finished: { label: 'Used up', tone: 'neutral' },
  cancelled: { label: 'Cancelled', tone: 'danger' }, expired: { label: 'Time is over', tone: 'neutral' },
}
const entryWords: Record<PackEntryKind, string> = { bought: 'Paid', used: 'Used', missed: 'Missed', returned: 'Paid back', expired: 'Not used in time' }
const unitWords = (count: number, kind: PackKind) => `${count} ${kind === 'training' ? 'lesson' : 'day'}${count === 1 ? '' : 's'}`
/** The note of a used day is the day itself. */
const noteOf = (note: string) => (/^\d{4}-\d{2}-\d{2}$/.test(note) ? showDay(note) : note)

const packsSchema = z.array(packSchema)
const offersSchema = z.array(packOfferSchema)
const spacesSchema = z.array(spaceSchema)
type Route = { name: 'packs' } | { name: 'offers' } | { name: 'offer'; offer?: PackOffer } | { name: 'pack'; id: string }

/** Packs a daycare sells, and all that customers have paid for, also the lessons of a trainer. */
export function PacksWork({ path, provider, startId, onBack, onChanged }: PartnerFeatureProps) {
  const { page, open, back } = useRoutes<Route>(startId ? { id: startId, name: 'pack' } : { name: 'packs' }, onBack)
  const load = useCallback(() => api(`${path}/packs`, packsSchema), [path])
  const packs = useLoad(load, 20_000)
  if (page.name === 'offers') return <OffersPage onBack={back} onOpen={(offer) => open(offer ? { name: 'offer', offer } : { name: 'offer' })} path={path} />
  if (page.name === 'offer') return <OfferForm offer={page.offer} onBack={back} path={path} />
  if (page.name === 'pack') {
    const pack = packs.data?.find(({ id }) => id === page.id)
    if (!pack) {
      return (
        <Page onBack={back} title="Pack">
          {packs.data ? <Empty icon={Ticket}>This pack is not in your list.</Empty> : packs.error ? <Failed error={packs.error} onRetry={() => void packs.reload()} /> : <Loading />}
        </Page>
      )
    }
    return <PackPage onBack={back} onChanged={() => Promise.all([packs.reload(), onChanged()])} onRefresh={packs.reload} pack={pack} path={path} />
  }
  return <SoldPacks error={packs.error} isDaycare={provider.works.includes('daycare')} onBack={back} onOffers={() => open({ name: 'offers' })} onOpen={(id) => open({ id, name: 'pack' })} onRefresh={packs.reload} packs={packs.data} />
}

function SoldPacks({ packs, error, isDaycare, onBack, onOffers, onOpen, onRefresh }: {
  packs: PackDto[] | undefined; error: string | undefined; isDaycare: boolean; onBack: () => void; onOffers: () => void; onOpen: (id: string) => void; onRefresh: () => Promise<void>
}) {
  const [show, setShow] = useState<'active' | 'ended'>('active')
  const shown = (packs ?? []).filter(({ status }) => (status === 'active') === (show === 'active'))
  return (
    <Page onBack={onBack} onRefresh={onRefresh} title="Packs">
      {isDaycare && (
        <Box>
          <Strong>Sell days in a pack</Strong>
          <Text tone="muted">Owners pay several days at once. They can buy a pack after the trial day of their pet went well.</Text>
          <Button label="Your packs and prices" onPress={onOffers} tone="soft" />
        </Box>
      )}
      <Heading>Sold packs</Heading>
      <Choices label="Show" onPress={setShow} options={[['active', 'Active'], ['ended', 'Ended']] as const} value={show} />
      {!packs && (error ? <Failed error={error} onRetry={() => void onRefresh()} /> : <Loading />)}
      {packs && shown.length === 0 && <Empty icon={Ticket}>{show === 'active' ? 'Packs that owners have paid show here.' : 'Used and cancelled packs show here.'}</Empty>}
      {shown.map((pack) => (
        <Box key={pack.id} onPress={() => onOpen(pack.id)}>
          <Row><Fill><Strong>{pack.name} for {pack.pet.name}</Strong></Fill><Tag {...stateWords[pack.status]} /></Row>
          <Text>{pack.customer.name || 'Customer'}</Text>
          <Text size="caption" tone="muted">{pack.status === 'active' ? `${pack.left} of ${unitWords(pack.units, pack.kind)} left${pack.endsOn ? `, until ${showDay(pack.endsOn)}` : ''}` : unitWords(pack.units, pack.kind)}</Text>
        </Box>
      ))}
    </Page>
  )
}

function PackPage({ pack, path, onBack, onRefresh, onChanged }: { pack: PackDto; path: string; onBack: () => void; onRefresh: () => Promise<void>; onChanged: () => Promise<unknown> }) {
  const say = useSay()
  const [isCancelling, setCancelling] = useState(false)
  const close = useCallback(() => setCancelling(false), [])
  const { kind, status, customer } = pack
  const isActive = status === 'active'
  const units = kind === 'training' ? 'lessons' : 'days'
  return (
    <Page
      onBack={onBack}
      onRefresh={onRefresh}
      overlay={isCancelling ? (
        <WordsSheet
          about={`The owner gets ${rupees(pack.cancelRefundPaise)} back for the ${unitWords(pack.left, kind)} that are left, and reads your reason. This cannot be undone.`}
          button="Cancel the pack"
          danger
          label="Why?"
          onClose={close}
          onSend={async (reason) => {
            await api(`${path}/packs/${pack.id}/cancel`, packSchema, { body: { reason }, method: 'POST' })
            await onChanged()
          }}
          title="Cancel this pack?"
        />
      ) : undefined}
      title={`${pack.name} for ${pack.pet.name}`}
    >
      <Box>
        <Row><Fill><Strong>{isActive ? `${unitWords(pack.left, kind)} left` : unitWords(pack.units, kind)}</Strong></Fill><Tag {...stateWords[status]} /></Row>
        {pack.space && <Line name="Space" value={pack.space.name} />}
        <Line name="Sold" value={unitWords(pack.units, kind)} />
        {isActive && <Line name="Booked and not used yet" value={unitWords(pack.booked, kind)} />}
        {pack.endsOn && <Line name="Last day to use it" value={showDay(pack.endsOn)} />}
        <Line name="Price" strong value={rupees(pack.totalPaise)} />
        {pack.refundPaise > 0 && <Line name="Given back" value={rupees(pack.refundPaise)} />}
        {pack.cancelReason ? <Text tone="muted">{pack.cancelReason}</Text> : null}
        <Text size="caption" tone="muted">{kind === 'training' ? 'You earn each lesson once it is used.' : 'You earn each day once the pet arrives.'}</Text>
      </Box>
      <Box>
        <Strong>{customer.name || 'Customer'}</Strong>
        {customer.phone ? <Button icon={Phone} label={`Call ${customer.phone}`} onPress={() => void Linking.openURL(`tel:+91${customer.phone}`).catch(() => say('This phone cannot open it.'))} tone="soft" /> : null}
      </Box>
      {pack.entries.length > 0 && <Heading>What happened with it</Heading>}
      {pack.entries.length > 0 && (
        <Box>
          {[...pack.entries].reverse().map((entry) => (
            <Line key={`${entry.at}-${entry.kind}-${entry.note}`} name={`${entryWords[entry.kind]}, ${entry.note ? noteOf(entry.note) : showTime(entry.at)}`} value={`${entry.units > 0 ? '+' : '−'}${unitWords(Math.abs(entry.units), kind)}`} />
          ))}
        </Box>
      )}
      {isActive && pack.booked > 0 && <Text tone="muted">To cancel this pack, first cancel the {units} that are booked with it.</Text>}
      {pack.canCancel && <Link danger label="Cancel this pack" onPress={() => setCancelling(true)} />}
    </Page>
  )
}

/* ---------- What a daycare sells ---------- */

function OffersPage({ path, onBack, onOpen }: { path: string; onBack: () => void; onOpen: (offer?: PackOffer) => void }) {
  const load = useCallback(() => api(`${path}/pack-offers`, offersSchema), [path])
  const { data, error, reload } = useLoad(load)
  return (
    <Page onBack={onBack} onRefresh={reload} title="Your packs">
      <Text tone="muted">Packs that are sold already keep their price and days, whatever you change here.</Text>
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data?.length === 0 && <Empty icon={Ticket}>Add your first pack, such as 10 days for the price of 9.</Empty>}
      {data?.map((offer) => (
        <Box key={offer.id} onPress={() => onOpen(offer)}>
          <Row><Fill><Strong>{offer.name}</Strong></Fill>{!offer.isActive && <Tag label="Switched off" />}</Row>
          <Text>{unitWords(offer.units, 'daycare')} · {rupees(offer.pricePaise)} · {offer.spaceName}</Text>
          <Text size="caption" tone="muted">To use within {offer.validDays} days</Text>
        </Box>
      ))}
      {data && <Button icon={Plus} label="Add a pack" onPress={() => onOpen()} />}
    </Page>
  )
}

function OfferForm({ path, offer, onBack }: { path: string; offer: PackOffer | undefined; onBack: () => void }) {
  const say = useSay()
  const load = useCallback(() => api(`${path}/spaces`, spacesSchema), [path])
  const { data, error, reload } = useLoad(load)
  const spaces = (data ?? []).filter(({ kind }) => kind === 'daycare')
  const [chosen, setSpace] = useState(offer?.spaceId)
  const spaceId = chosen ?? spaces[0]?.id
  const space = spaces.find(({ id }) => id === spaceId)
  const [values, setValues] = useState({ name: offer?.name ?? '', price: offer ? inForm(offer.pricePaise) : '', units: String(offer?.units ?? 10), validDays: String(offer?.validDays ?? 60) })
  const [isActive, setActive] = useState(offer?.isActive ?? true)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, run] = useBusy()
  const problem = (...names: string[]) => names.filter((name) => errors[name]).map((name) => <Text key={name} size="caption" tone="danger">{errors[name]}</Text>)
  const field = (name: keyof typeof values, label: string, wrong: string, more: Partial<Parameters<typeof Input>[0]> = {}) => (
    <Input label={label} value={values[name]} {...more} onChangeText={(next) => {
      setValues((now) => ({ ...now, [name]: next }))
      setErrors((now) => ({ ...now, [wrong]: '', all: '' }))
    }} {...(errors[wrong] ? { error: errors[wrong] } : {})} />
  )
  const [units, pricePaise] = [toCount(values.units), toPaise(values.price)]
  const save = () =>
    run(async () => {
      const checked = packOfferInputSchema.safeParse({ isActive, name: values.name, pricePaise, spaceId, units, validDays: toCount(values.validDays) })
      if (!checked.success) {
        const wrong = Object.fromEntries([...checked.error.issues].reverse().map(({ path: [key], message }) => [String(key), message]))
        return setErrors({
          ...wrong,
          ...(pricePaise === undefined ? { pricePaise: 'Enter a price in rupees, such as 4500.' } : {}),
          ...(units === undefined ? { units: 'Enter a number, at least 2.' } : {}),
          ...(toCount(values.validDays) === undefined ? { validDays: 'Enter a number, at least 7.' } : {}),
          all: 'Please correct the fields above.',
        })
      }
      try {
        await api(`${path}/pack-offers${offer ? `/${offer.id}` : ''}`, packOfferSchema, { body: checked.data, method: offer ? 'PUT' : 'POST' })
        say('Saved.', 'success')
        onBack()
      } catch (e) {
        setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: whyOf(e) })
      }
    })
  const title = offer ? offer.name : 'New pack'
  if (!data) return <Page onBack={onBack} title={title}>{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  if (!spaces.length) return <Page onBack={onBack} title={title}><Empty icon={Ticket}>A pack is for one of your daycare spaces. Add a daycare space first.</Empty></Page>
  return (
    <Page onBack={onBack} title={title}>
      {field('name', 'Name customers see', 'name', { maxLength: 60, placeholder: 'Ten days' })}
      <Choices label="For this space" onPress={(id) => {
        setSpace(id)
        setErrors((now) => ({ ...now, spaceId: '', all: '' }))
      }} options={spaces.map(({ id, name }) => [id, name] as const)} value={spaceId} />
      {problem('spaceId')}
      <Row>
        <Fill>{field('units', 'Days in the pack', 'units', { keyboardType: 'number-pad', maxLength: 2 })}</Fill>
        <Fill>{field('price', 'Price for all (₹)', 'pricePaise', { keyboardType: 'decimal-pad', maxLength: 9 })}</Fill>
      </Row>
      {units && pricePaise ? <Text size="caption" tone="muted">That is about {rupees(Math.floor(pricePaise / units))} a day.{space ? ` A single day costs ${rupees(space.pricePaise)}.` : ''}</Text> : null}
      {field('validDays', 'Days until it ends, from the payment', 'validDays', { keyboardType: 'number-pad', maxLength: 3 })}
      <Text size="caption" tone="muted">Days that are not used by then are lost for the owner, and you earn them.</Text>
      <Box>
        <Row>
          <Fill><Strong>Owners can buy it</Strong><Text size="caption" tone="muted">Sold packs stay as they are.</Text></Fill>
          <Toggle label="Owners can buy it" onChange={setActive} value={isActive} />
        </Row>
      </Box>
      {problem('all')}
      <Button busy={busy} label="Save" onPress={() => void save()} />
    </Page>
  )
}
