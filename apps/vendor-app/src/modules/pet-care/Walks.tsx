import { useCallback, useState } from 'react'
import { walkEventKinds, walkSchema } from '@shared/contracts/pet-care'
import type { WalkDto } from '@shared/contracts/pet-care'
import type { WalkOffer } from '@shared/contracts/pet-care/partner'
import { Dog, IndianRupee, TriangleAlert } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { locate } from '../../location'
import { Box, Button, Choices, Empty, Failed, Fill, Heading, Input, Link, Loading, Page, Row, Sheet, Strong, Tag, Text, Toggle, useNow, useSay } from '../../ui'
import { useBusy, useLoad } from '../../useLoad'
import { isOpen, isTracked, rupees, showClock, showTime, timeLeft, toneOf, walkEventWords, walkWords } from './model'
import { Customer, Line, PetLine, PhotoField, Photos, ProblemSheet } from './parts'
import { whyOf } from './why'

const dogsOf = (pets: WalkDto['pets']) => pets.map(({ name }) => name).join(' and ')

export function WalkCard({ walk, onPress }: { walk: WalkDto; onPress: () => void }) {
  return (
    <Box alert={walk.status === 'incident'} onPress={onPress}>
      <Row>
        <Fill><Strong>{showTime(walk.startsAt)}</Strong></Fill>
        <Tag label={walkWords[walk.status]} tone={toneOf(walk.status)} />
      </Row>
      <Text>{dogsOf(walk.pets)} · {walk.minutes} minutes</Text>
      <Text size="caption" tone="muted">{walk.customer.name} · {walk.address.line}</Text>
    </Box>
  )
}

/** Walks nobody took yet, then the ones this walker took. */
export function Walks({ path, offers, walks, error, onOpen, onChanged }: { path: string; offers: WalkOffer[] | undefined; walks: WalkDto[] | undefined; error: string | undefined; onOpen: (id: string) => void; onChanged: () => Promise<unknown> }) {
  const say = useSay()
  const now = useNow()
  const [busy, run] = useBusy()
  const accept = (id: string) =>
    run(async () => {
      try {
        await api(`${path}/walks/${id}/accept`, walkSchema, { body: {}, method: 'POST' })
        onOpen(id)
      } catch (e) {
        say(whyOf(e))
      }
      await onChanged()
    })
  if (!walks || !offers) return error ? <Failed error={error} onRetry={() => void onChanged()} /> : <Loading />
  const open = walks.filter(({ status }) => isOpen(status)).reverse()
  const past = walks.filter(({ status }) => !isOpen(status))
  return (
    <>
      {error ? <Text tone="danger">{error}</Text> : null}
      <Heading>New walks near you</Heading>
      {offers.length === 0 && <Empty icon={Dog}>New walks ring here while you take bookings.</Empty>}
      {offers.map((offer) => (
        <Box alert key={offer.id}>
          <Row>
            <Fill><Strong>{showTime(offer.startsAt)}</Strong></Fill>
            <Strong>{rupees(offer.earnPaise)}</Strong>
          </Row>
          <Text>{offer.minutes} minutes · {offer.area} · {offer.distanceKm} km from you</Text>
          {offer.pets.map((pet) => <PetLine key={pet.id} pet={pet} />)}
          {offer.handlingNote ? <Text size="caption">{offer.handlingNote}</Text> : null}
          <Text size="caption" tone="danger">{timeLeft(offer.searchUntil, now)}</Text>
          <Button busy={busy} label="Take this walk" onPress={() => void accept(offer.id)} />
        </Box>
      ))}
      {open.length > 0 && <Heading>Your walks</Heading>}
      {open.map((walk) => <WalkCard key={walk.id} onPress={() => onOpen(walk.id)} walk={walk} />)}
      {past.length > 0 && <Heading>Past</Heading>}
      {past.map((walk) => <WalkCard key={walk.id} onPress={() => onOpen(walk.id)} walk={walk} />)}
    </>
  )
}

/** From meeting the dog to giving it back. */
export function WalkPage({ path, id, onBack, onChanged }: { path: string; id: string; onBack: () => void; onChanged: () => Promise<unknown> }) {
  const at = `${path}/walks/${id}`
  const load = useCallback(() => api(at, walkSchema), [at])
  const { data: walk, error, reload } = useLoad(load, 15_000)
  const [open, setOpen] = useState<'receive' | 'return' | 'event' | 'problem' | 'giveBack' | 'noShow' | 'cash'>()
  const [busy, run] = useBusy()
  const say = useSay()
  const now = useNow()
  const close = useCallback(() => setOpen(undefined), [])
  const act = async (step: string, body: object = {}, schema: z.ZodType = walkSchema) => {
    await api(`${at}/${step}`, schema, { body, method: 'POST' })
    await onChanged()
  }
  const tap = (step: string, body?: object) => void run(() => act(step, body).then(reload).catch((e: unknown) => say(whyOf(e))))
  /** Asks for the location first: without it the owner would see an empty map. */
  const start = () =>
    void run(async () => {
      try {
        await locate()
        await act('start')
        await reload()
      } catch (e) {
        say(whyOf(e))
      }
    })
  const giveBack = () =>
    void run(async () => {
      try {
        await act('give-back', {}, z.null())
        onBack()
      } catch (e) {
        say(whyOf(e))
        close()
      }
    })

  if (!walk) return <Page onBack={onBack} title="Walk">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const { status } = walk
  const dogs = dogsOf(walk.pets)
  const minutes = walk.startedAt ? Math.max(0, Math.floor((now - Date.parse(walk.startedAt)) / 60_000)) : 0
  return (
    <Page
      onBack={onBack}
      onRefresh={reload}
      overlay={
        open === 'receive' ? (
          <HandoverSheet dogs={dogs} isStart onClose={close} onSend={(body) => act('receive', body).then(reload)} />
        ) : open === 'return' ? (
          <HandoverSheet dogs={dogs} isStart={false} onClose={close} onSend={(body) => act('return', body).then(reload)} />
        ) : open === 'event' ? (
          <EventSheet onClose={close} onSend={(body) => act('events', body, z.null())} />
        ) : open === 'problem' ? (
          <ProblemSheet
            onClose={close}
            onSent={() => {
              close()
              void Promise.all([reload(), onChanged()])
            }}
            orderId={id}
            path={path}
          />
        ) : open === 'giveBack' ? (
          <Sheet onClose={close} title="Give this walk back?">
            <Text tone="muted">We look for another walker. Do this as early as you can.</Text>
            <Button busy={busy} label="I cannot come" onPress={giveBack} tone="danger" />
          </Sheet>
        ) : open === 'noShow' ? (
          <Sheet onClose={close} title="Nobody is there?">
            <Text tone="muted">Call the owner first. The walk is cancelled, and the owner pays the fee for your visit.</Text>
            <Button busy={busy} label="Yes, nobody is there" onPress={() => { close(); tap('no-show') }} tone="danger" />
          </Sheet>
        ) : open === 'cash' ? (
          <Sheet onClose={close} title={`Did you get ${rupees(walk.duePaise)}?`}>
            <Text tone="muted">Say yes only when the money is in your hand.</Text>
            <Button busy={busy} icon={IndianRupee} label={`Yes, I got ${rupees(walk.duePaise)} in cash`} onPress={() => { close(); tap('cash', { amountPaise: walk.duePaise }) }} />
          </Sheet>
        ) : undefined
      }
      title={`Walk with ${dogs}`}
    >
      <Box alert={status === 'incident'}>
        <Row>
          <Fill><Strong>{showTime(walk.startsAt)}</Strong></Fill>
          <Tag label={walkWords[status]} tone={toneOf(status)} />
        </Row>
        <Text tone="muted">{walk.minutes} minutes{isTracked(status) ? `, ${minutes} gone` : ''}</Text>
        {walk.cancelReason ? <Text tone="muted">{walk.cancelReason}</Text> : null}
        {status === 'assigned' && <Button label="I am with the dog" onPress={() => setOpen('receive')} />}
        {status === 'pet_received' && <Button busy={busy} label="Start the walk" onPress={start} />}
        {isTracked(status) && (
          <>
            <Text size="caption" tone="muted">The owner sees where you are until you give the dog back.</Text>
            <Button label="Write something down" onPress={() => setOpen('event')} tone="soft" />
            {status === 'incident' && <Button busy={busy} label="All is well, go on" onPress={start} tone="soft" />}
            <Button label="Give the dog back" onPress={() => setOpen('return')} />
          </>
        )}
        {walk.duePaise > 0 && !['requested', 'assigned'].includes(status) && <Button icon={IndianRupee} label={`Take ${rupees(walk.duePaise)} in cash`} onPress={() => setOpen('cash')} tone="soft" />}
      </Box>
      <Box>
        {walk.pets.map((pet) => <PetLine key={pet.id} pet={pet} />)}
        <Text>{walk.handlingNote || 'The owner wrote no special notes.'}</Text>
        <Text size="caption" tone="muted">Keep the dog on the leash all the time.</Text>
      </Box>
      <Customer address={walk.address} customer={walk.customer} isNew={walk.status === 'requested'} />
      {walk.summary && (
        <Box>
          <Strong>{walk.summary.minutes} min, {(walk.summary.meters / 1000).toFixed(1)} km</Strong>
          {walk.summary.events.map((event) => <Text key={event.at} size="caption" tone="muted">{showClock(event.at)} {walkEventWords[event.kind]}{event.note && `: ${event.note}`}</Text>)}
          {walk.summary.note ? <Text>{walk.summary.note}</Text> : null}
        </Box>
      )}
      <Photos photos={[walk.startPhoto, walk.returnPhoto].filter(Boolean)} />
      <Box>
        <Line name="Price of the walk" value={rupees(walk.totalPaise)} />
        <Line name={walk.duePaise > 0 ? 'Still to pay' : 'Payment'} value={walk.duePaise > 0 ? rupees(walk.duePaise) : walk.paymentStatus === 'paid' ? 'Paid' : 'Nothing to pay'} />
      </Box>
      {walk.review && <Box><Strong>{walk.review.rating} of 5 stars</Strong>{walk.review.comment ? <Text>{walk.review.comment}</Text> : null}</Box>}
      {status === 'assigned' && now >= Date.parse(walk.startsAt) && <Link danger label="Nobody is there" onPress={() => setOpen('noShow')} />}
      {status === 'assigned' && <Link danger label="I cannot come" onPress={() => setOpen('giveBack')} />}
      {!['requested', 'assigned', 'cancelled', 'unfilled'].includes(status) && <Button icon={TriangleAlert} label="Report a problem" onPress={() => setOpen('problem')} tone="danger" />}
    </Page>
  )
}

/** The dog changes hands: the owner reads a code, and a photo shows how the dog is. */
function HandoverSheet({ dogs, isStart, onClose, onSend }: { dogs: string; isStart: boolean; onClose: () => void; onSend: (body: object) => Promise<unknown> }) {
  const [code, setCode] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const [isLeashChecked, setLeash] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const send = () =>
    run(async () => {
      const problem = !/^\d{4}$/.test(code) ? 'Enter the 4-digit code.' : !photos[0] ? `Take a photo of ${dogs}.` : isStart && !isLeashChecked ? 'Check the leash first.' : ''
      setError(problem)
      if (problem) return
      try {
        await onSend({ code, photo: photos[0], ...(isStart ? { isLeashChecked } : { note }) })
        onClose()
      } catch (e) {
        setError(whyOf(e))
      }
    })
  return (
    <Sheet onClose={onClose} title={isStart ? `Take ${dogs} with you` : `Give ${dogs} back`}>
      <Input keyboardType="number-pad" label="Code the owner reads to you" maxLength={4} onChangeText={(text) => setCode(text.replace(/\D/g, ''))} value={code} />
      <PhotoField cameraOnly label={isStart ? 'Photo before the walk' : 'Photo after the walk'} max={1} onChange={setPhotos} photos={photos} />
      {isStart ? (
        <Row>
          <Fill><Text>The leash and collar are tight and whole</Text></Fill>
          <Toggle label="The leash and collar are tight and whole" onChange={setLeash} value={isLeashChecked} />
        </Row>
      ) : (
        <Input label="How the walk was (optional)" maxLength={500} multiline onChangeText={setNote} value={note} />
      )}
      {error !== '' && <Text tone="danger">{error}</Text>}
      <Button busy={busy} label={isStart ? 'The dog is with me' : 'The owner has the dog'} onPress={() => void send()} />
    </Sheet>
  )
}

const eventOptions = walkEventKinds.map((kind) => [kind, walkEventWords[kind]] as const)
const newId = () => 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16))
function EventSheet({ onClose, onSend }: { onClose: () => void; onSend: (body: object) => Promise<unknown> }) {
  const say = useSay()
  // Made once, so a second try after a bad network is the same event.
  const [{ id, at }] = useState(() => ({ at: new Date().toISOString(), id: newId() }))
  const [kind, setKind] = useState<(typeof walkEventKinds)[number]>()
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const send = () =>
    run(async () => {
      if (!kind) return setError('Choose one.')
      try {
        await onSend({ at, id, kind, note })
        say('The owner sees it now.', 'success')
        onClose()
      } catch (e) {
        setError(whyOf(e))
      }
    })
  return (
    <Sheet onClose={onClose} title="What happened?">
      <Choices label="Kind" onPress={setKind} options={eventOptions} value={kind} />
      <Input label="Note (optional)" maxLength={300} onChangeText={setNote} value={note} />
      {error !== '' && <Text tone="danger">{error}</Text>}
      <Button busy={busy} label="Save" onPress={() => void send()} />
    </Sheet>
  )
}
