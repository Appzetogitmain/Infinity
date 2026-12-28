import { useCallback, useState } from 'react'
import { Linking, View } from 'react-native'
import { ApiRequestError } from '@shared/contracts/http'
import type { PetDto } from '@shared/contracts/pet-care'
import { buyPackSchema, packChoiceSchema, packSchema } from '@shared/contracts/pet-care/packs'
import type { PackChoice, PackDto, PackEntryKind, PackState } from '@shared/contracts/pet-care/packs'
import { z } from 'zod'
import { api } from '../../api'
import type { User } from '../../auth'
import { newId, rupees } from '../../kit/format'
import { Stack, usePages } from '../../kit/pages'
import { useLoad } from '../../kit/useLoad'
import { Cover } from './Cover'
import type { FeatureProps } from './features'
import { addDays, showDay, showTime, today } from './model'
import { fetchPacks, freeOf, unitWords } from './PacksParts'
import { Body, Btn, CancelSheet, Failed, Header, Line, Loading, Notice, Photo, Pick, Press, SectionHead, Sheet, StatusPill, Words, box, icons, text } from './parts'
import { CancelNote, PaySheet, cancelReasons } from './sheets'
import { whyOf } from './why'

const words: Record<PackState, { label: string; tone: 'live' | 'done' | 'off' }> = {
  awaiting_payment: { label: 'Please pay', tone: 'live' }, active: { label: 'Active', tone: 'live' }, finished: { label: 'Used up', tone: 'done' },
  cancelled: { label: 'Cancelled', tone: 'off' }, expired: { label: 'Time is over', tone: 'off' },
}
const entryWords: Record<PackEntryKind, string> = { bought: 'Paid', used: 'Used', missed: 'Missed', returned: 'Paid back', expired: 'Not used in time' }
const isOpen = ({ status }: PackDto) => status === 'active' || status === 'awaiting_payment'
/** The note of a used day is the day itself. */
const noteOf = (note: string) => (/^\d{4}-\d{2}-\d{2}$/.test(note) ? showDay(note) : note)
const inWords = (at: string) => showTime(at).replace(/^T/, 't')

type Route = { name: 'pack'; id: string } | { name: 'buy' }

/** Days of daycare, or lessons, that are paid before. */
export function PacksPages({ user, pets, pet, onAddPet, onPetId, startId, onBack, onChanged }: FeatureProps) {
  const { pages, open, back, reset } = usePages<Route>()
  const packs = useLoad(fetchPacks, 20_000)
  const refresh = () => Promise.all([packs.reload(), onChanged()])
  return (
    <Stack
      back={back}
      first={() => startId ? <Pack id={startId} onBack={onBack} onChanged={refresh} user={user} /> : <MyPacks onBack={onBack} onBuy={() => open({ name: 'buy' })} onOpen={(id) => open({ id, name: 'pack' })} packs={packs} />}
      onClose={onBack}
      pages={pages}
      show={(page) => (
        <View style={box.page}>
          {page.name === 'pack' ? <Pack id={page.id} onBack={back} onChanged={refresh} user={user} />
          : pet ? <Buy onBack={back} onDone={async (id) => {
            await refresh()
            reset({ id, name: 'pack' })
          }} onPetId={onPetId} pet={pet} pets={pets} /> : <><Header onBack={back} title="Buy a pack" /><Notice action={{ label: 'Add your pet', onPress: onAddPet }} body="A daycare sells its packs once your pet has passed a trial day there." icon={icons.paw} title="Who is it for?" /></>}
        </View>
      )}
    />
  )
}

function MyPacks({ packs: { data, error, reload }, onBack, onBuy, onOpen }: {
  packs: { data: PackDto[] | undefined; error: string | undefined; reload: () => Promise<void> }; onBack: () => void; onBuy: () => void; onOpen: (id: string) => void
}) {
  const now = (data ?? []).filter(isOpen)
  const past = (data ?? []).filter((pack) => !isOpen(pack))
  return (
    <>
      <Header onBack={onBack} title="Packs of days" />
      <Body>
        <Cover about="Pay for several days at once, usually for less than single days" picture="packs" title="More daycare days together" />
        <Btn label="Buy a pack" onPress={onBuy} />
        {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
        {data?.length === 0 && <Notice body="Your packs of days and lessons show here, with what is left." icon={icons.wallet} title="No packs yet" />}
        {now.map((pack) => <PackRow key={pack.id} onPress={() => onOpen(pack.id)} pack={pack} />)}
        {past.length > 0 && <SectionHead title="Ended" />}
        {past.map((pack) => <PackRow key={pack.id} onPress={() => onOpen(pack.id)} pack={pack} />)}
      </Body>
    </>
  )
}

function PackRow({ pack, onPress }: { pack: PackDto; onPress: () => void }) {
  const { label, tone } = words[pack.status]
  return (
    <Press accessibilityLabel={`${pack.name} for ${pack.pet.name}, ${label}`} onPress={onPress} style={box.card}>
      <View style={box.between}>
        <Words style={[text.strong, box.fill]}>{pack.name} for {pack.pet.name}</Words>
        <StatusPill label={label} tone={tone} />
      </View>
      <Words>{pack.provider.name}</Words>
      {pack.status === 'active' && <Words style={text.strong}>{pack.left} of {unitWords(pack.units, pack.kind)} left{pack.endsOn ? `, until ${showDay(pack.endsOn)}` : ''}</Words>}
      {pack.payBy && <Words style={text.strong}>Pay {rupees(pack.duePaise)} before {inWords(pack.payBy)}</Words>}
    </Press>
  )
}

/** One pack: what is left, what it was used for, and paying or cancelling it. */
function Pack({ id, user, onBack, onChanged }: { id: string; user: User; onBack: () => void; onChanged: () => Promise<unknown> }) {
  const path = `/pet-care/packs/${id}`
  const load = useCallback(() => api(path, packSchema), [path])
  const { data: pack, error, reload } = useLoad(load, 15_000)
  const [sheet, setSheet] = useState<'pay' | 'cancel'>()
  const [problem, setProblem] = useState('')
  const close = () => setSheet(undefined)
  const refresh = () => Promise.all([reload(), onChanged()])
  if (!pack) return <><Header onBack={onBack} title="Your pack" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>
  const { status, kind, provider, pet } = pack
  const { label, tone } = words[status]
  const isActive = status === 'active'
  const units = kind === 'training' ? 'lessons' : 'days'
  return (
    <>
      <Header onBack={onBack} title={`${pack.name} for ${pet.name}`} />
      <Body>
        <View style={box.card}>
          <View style={box.between}>
            <Words style={[text.strong, box.fill]}>{isActive ? `${unitWords(pack.left, kind)} left` : unitWords(pack.units, kind)}</Words>
            <StatusPill label={label} tone={tone} />
          </View>
          <Line name="Bought" value={unitWords(pack.units, kind)} />
          {isActive && <Line name="Booked and not used yet" value={unitWords(pack.booked, kind)} />}
          {isActive && <Line name="Free to book" value={unitWords(freeOf(pack), kind)} />}
          {pack.endsOn ? <Line name="Last day to use it" value={showDay(pack.endsOn)} /> : status === 'awaiting_payment' ? <Line name="Valid" value={`${pack.validDays} days from the payment`} /> : null}
          {pack.payBy && <Words>Pay before {inWords(pack.payBy)}. After that it is cancelled by itself and costs nothing.</Words>}
          {pack.cancelReason !== '' && <Words>{pack.cancelReason}</Words>}
          {isActive && kind === 'daycare' && freeOf(pack) > 0 && <Words>To use a day, open Daycare, choose the day and {pack.space?.name ?? 'the space'}, and pay with this pack.</Words>}
        </View>

        <View style={box.card}>
          <Line name="Price" strong value={rupees(pack.totalPaise)} />
          {pack.refundPaise > 0 && <Line name="Given back to your wallet" value={rupees(pack.refundPaise)} />}
          {pack.canPayOnline && <Btn icon={icons.wallet} label={`Pay ${rupees(pack.duePaise)}`} onPress={() => setSheet('pay')} />}
        </View>

        <View style={box.card}>
          <Words style={text.strong}>{provider.name}</Words>
          {pack.space && <Words>{pack.space.name}</Words>}
          <Btn icon={icons.phone} label="Call" onPress={() => void Linking.openURL(`tel:+91${provider.phone}`).catch(() => setProblem('This phone cannot make calls.'))} tone="plain" />
          {problem !== '' && <Words style={text.error}>{problem}</Words>}
        </View>

        {pack.entries.length > 0 && (
          <View style={box.card}>
            <Words style={text.strong}>What happened with it</Words>
            {[...pack.entries].reverse().map((entry) => (
              <Line key={`${entry.at}-${entry.kind}-${entry.note}`} name={`${entryWords[entry.kind]}${entry.note ? `, ${noteOf(entry.note)}` : ''}`} value={`${entry.units > 0 ? '+' : '−'}${unitWords(Math.abs(entry.units), kind)}`} />
            ))}
          </View>
        )}

        {isActive && pack.booked > 0 && <Words>To cancel this pack, first cancel the {units} that are booked with it.</Words>}
        {pack.canCancel && <CancelNote paidPaise={isActive ? pack.totalPaise : 0} refundPaise={pack.cancelRefundPaise} />}
        {pack.canCancel && isActive && <Words style={text.small}>{units === 'days' ? 'Days' : 'Lessons'} you did not use are paid back at the price you paid for each. After the last day nothing is paid back.</Words>}
        {pack.canCancel && <Btn label="Cancel this pack" onPress={() => setSheet('cancel')} tone="danger" />}
      </Body>
      {sheet === 'pay' && <PaySheet duePaise={pack.duePaise} isOnlineOnly onClose={close} onDone={refresh} orderId={id} user={user} />}
      {sheet === 'cancel' && (
        <CancelSheet label="Cancel pack" onCancel={async (reason) => {
          await api(`${path}/cancel`, packSchema, { body: { reason }, method: 'POST' })
          await refresh()
        }} onClose={close} reasons={cancelReasons} />
      )}
    </>
  )
}

const choicesSchema = z.array(packChoiceSchema)
/** Only where the pet has passed its trial day, so the list can be empty. */
function Buy({ pets, pet, onPetId, onBack, onDone }: { pets: PetDto[]; pet: PetDto; onPetId: (id: string) => void; onBack: () => void; onDone: (id: string) => Promise<void> }) {
  const load = useCallback(() => api(`/pet-care/pack-offers?petId=${pet.id}`, choicesSchema), [pet.id])
  const { data, error, isLoading, reload } = useLoad(load)
  const [chosen, setChosen] = useState<PackChoice>()
  return (
    <>
      <Header onBack={onBack} title="Buy a pack" />
      <Body>
        {pets.length > 1 && <Pick label="For" onPick={onPetId} options={pets.map(({ id, name }) => [id, name] as const)} value={pet.id} />}
        {error && !isLoading ? <Failed error={error} onRetry={() => void reload()} />
        : isLoading || !data ? <Loading />
        : data.length === 0 ? <Notice body={`A daycare sells its packs once ${pet.name} has passed the trial day there. Book one day in Daycare first. If it goes well, the packs of that daycare show here.`} icon={icons.wallet} title={`No packs for ${pet.name} yet`} />
        : data.map((offer) => (
          <Press accessibilityLabel={`${offer.name} at ${offer.provider.name}, ${rupees(offer.pricePaise)}`} key={offer.id} onPress={() => setChosen(offer)} style={box.card}>
            <View style={box.between}>
              <Words style={[text.strong, box.fill]}>{offer.name}</Words>
              <Words style={text.strong}>{rupees(offer.pricePaise)}</Words>
            </View>
            <Words>{[offer.provider.name, offer.provider.area].filter(Boolean).join(' · ')}</Words>
            <Words>{offer.spaceName} · {unitWords(offer.units, 'daycare')}, {rupees(offer.dayPaise)} a day</Words>
            <Words>To use within {offer.validDays} days</Words>
          </Press>
        ))}
      </Body>
      {chosen && (
        <BuySheet
          key={chosen.id}
          offer={chosen}
          onClose={() => setChosen(undefined)}
          onDone={onDone}
          onStale={() => void reload()}
          pet={pet}
        />
      )}
    </>
  )
}

function BuySheet({ offer, pet, onClose, onDone, onStale }: { offer: PackChoice; pet: PetDto; onClose: () => void; onDone: (id: string) => Promise<void>; onStale: () => void }) {
  const [key] = useState(newId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [isStale, setStale] = useState(false)
  const buy = async () => {
    setBusy(true)
    setError('')
    try {
      const body = buyPackSchema.parse({ expectedTotalPaise: offer.pricePaise, offerId: offer.id, petId: pet.id })
      const { id } = await api('/pet-care/packs', packSchema, { body, headers: { 'Idempotency-Key': key }, method: 'POST' })
      await onDone(id)
    } catch (e) {
      setError(whyOf(e))
      setBusy(false)
      // The price or the offer changed: this sheet shows the old one, so it can only be closed.
      if (e instanceof ApiRequestError && ['PRICE_CHANGED', 'NOT_OFFERED'].includes(e.code ?? '')) {
        setStale(true)
        onStale()
      }
    }
  }
  return (
    <Sheet footer={isStale ? <Btn label="See the packs again" onPress={onClose} /> : <Btn busy={busy} label={`Buy for ${rupees(offer.pricePaise)}`} onPress={() => void buy()} />} onClose={onClose} title={offer.name}>
      <View style={box.row}>
        <Photo icon={icons.paw} style={{ borderRadius: 14, height: 52, width: 52 }} uri={pet.photo} />
        <View style={box.fill}><Words style={text.strong}>{pet.name}</Words><Words>{offer.spaceName} at {offer.provider.name}</Words></View>
      </View>
      <Line name="Days" value={String(offer.units)} />
      <Line name="Price for each day" value={rupees(offer.dayPaise)} />
      <Line name="Last day, if you pay today" value={showDay(addDays(today(), offer.validDays))} />
      <Line name="Total" strong value={rupees(offer.pricePaise)} />
      <Words style={text.small}>You pay online on the next page. If you cancel the pack, unused days are paid back at this price for each day. Days that are not used by the last day are lost.</Words>
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}
