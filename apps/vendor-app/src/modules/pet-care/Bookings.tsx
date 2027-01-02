import { useCallback, useState } from 'react'
import { workOf } from '@shared/contracts/pet-care'
import type { RefusalReason, Vaccine } from '@shared/contracts/pet-care'
import { partnerBookingSchema, petHealthSchema } from '@shared/contracts/pet-care/partner'
import type { PartnerBookingDto } from '@shared/contracts/pet-care/partner'
import { refusalReasons, vaccineNames, vaccines } from '@shared/contracts/pet-care'
import { CalendarCheck, FileHeart, IndianRupee, Plus, TriangleAlert } from 'lucide-react-native'
import { api } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Heading, Input, Link, Loading, Page, Row, Sheet, Strong, Tag, Text, useNow, useSay } from '../../ui'
import { useBusy, useLoad } from '../../useLoad'
import { bookingWords, inForm, isOpen, maskDate, placeWords, refusalWords, rupees, showDay, showTime, timeLeft, toDay, toGrams, toPaise, toneOf } from './model'
import { Check, Customer, Line, PetLine, PhotoField, Photos, ProblemSheet, WordsSheet } from './parts'
import { PlanForm } from './TrainingForm'
import { Trials, VisitPlan } from './TrainingParts'
import { whyOf } from './why'

export function BookingCard({ booking, onPress }: { booking: PartnerBookingDto; onPress: () => void }) {
  const now = useNow()
  return (
    <Box alert={booking.status === 'requested'} onPress={onPress}>
      <Row>
        <Fill><Strong>{showTime(booking.startsAt)}</Strong></Fill>
        <Tag label={bookingWords[booking.status]} tone={toneOf(booking.status)} />
      </Row>
      <Text>{booking.service.name}</Text>
      <Text size="caption" tone="muted">{booking.pet.name} · {booking.customer.name || 'Customer'} · {placeWords[booking.place]} · {booking.pack && booking.totalPaise === 0 ? 'Paid with the plan' : rupees(booking.totalPaise)}</Text>
      {booking.replyBy && <Text size="caption" tone="danger">Answer it: {timeLeft(booking.replyBy, now)}</Text>}
      {booking.status === 'completed' && booking.duePaise > 0 && <Text size="caption" tone="danger">{rupees(booking.duePaise)} still to be paid</Text>}
    </Box>
  )
}

/** The chips over the list of bookings. */
export const bookingFilters = [['new', 'To answer'], ['open', 'Coming'], ['past', 'Past']] as const
export type BookingFilter = (typeof bookingFilters)[number][0]

export function Bookings({ bookings, error, filter, onOpen, onRetry }: { bookings: PartnerBookingDto[] | undefined; error: string | undefined; filter: BookingFilter; onOpen: (id: string) => void; onRetry: () => void }) {
  if (!bookings) return error ? <Failed error={error} onRetry={onRetry} /> : <Loading />
  const shown = bookings.filter(({ status }) => (filter === 'new' ? status === 'requested' : filter === 'open' ? isOpen(status) && status !== 'requested' : !isOpen(status)))
  if (filter === 'past') shown.reverse()
  return (
    <>
      {error ? <Text tone="danger">{error}</Text> : null}
      {shown.length === 0 && <Empty icon={CalendarCheck}>{filter === 'new' ? 'Nothing waits for your answer.' : filter === 'open' ? 'No bookings are coming up.' : 'Finished bookings show here.'}</Empty>}
      {shown.map((booking) => <BookingCard booking={booking} key={booking.id} onPress={() => onOpen(booking.id)} />)}
    </>
  )
}

type Open = 'decline' | 'cancel' | 'checkIn' | 'refuse' | 'extra' | 'finish' | 'health' | 'problem' | 'cash' | 'noShow' | 'stop' | 'plan'

/** One booking, with only the steps that can be taken now. */
export function BookingPage({ path, id, onBack, onChanged }: { path: string; id: string; onBack: () => void; onChanged: () => Promise<unknown> }) {
  const at = `${path}/bookings/${id}`
  const load = useCallback(() => api(at, partnerBookingSchema), [at])
  const { data: booking, error, reload } = useLoad(load, 15_000)
  const [open, setOpen] = useState<Open>()
  const [busy, run] = useBusy()
  const say = useSay()
  const now = useNow()
  const close = useCallback(() => setOpen(undefined), [])
  /** Does one step. Throws when the server refuses, so a sheet can show why. */
  const act = async (step: string, body: object = {}) => {
    await api(`${at}/${step}`, partnerBookingSchema, { body, method: 'POST' })
    await Promise.all([reload(), onChanged()])
  }
  const tap = (step: string, body?: object) => void run(() => act(step, body).catch((e: unknown) => say(whyOf(e))))

  if (!booking) return <Page onBack={onBack} title="Booking">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const { status } = booking
  const isHere = status === 'checked_in' || status === 'in_service'
  const work = workOf[booking.service.type]
  const isVet = work === 'veterinary'
  const isTraining = work === 'training'
  const isLesson = booking.pack !== null
  const lastDone = () => Promise.all([reload(), onChanged()])
  if (open === 'plan') return <PlanForm from={{ assessmentId: id, pet: booking.pet.name }} onBack={close} onDone={() => void lastDone().then(close)} path={path} />
  return (
    <Page
      onBack={onBack}
      onRefresh={reload}
      overlay={
        open === 'decline' ? (
          <WordsSheet about="The owner reads this, and can look for another time or partner." button="Decline" danger label="Why can you not take it?" onClose={close} onSend={(reason) => act('decline', { reason })} title="Decline this booking?" />
        ) : open === 'cancel' ? (
          <WordsSheet about="The owner gets everything back that was paid." button="Cancel the booking" danger label="Why?" onClose={close} onSend={(reason) => act('cancel', { reason })} title="Cancel this booking?" />
        ) : open === 'checkIn' ? (
          <CheckInSheet isGrooming={work === 'grooming'} onClose={close} onSend={(body) => act('check-in', body)} pet={booking.pet.name} />
        ) : open === 'refuse' ? (
          <RefuseSheet isLesson={isLesson} onClose={close} onSend={(body) => act('refuse', body)} visitFeePaise={booking.visitFeePaise} />
        ) : open === 'extra' ? (
          <ExtraSheet onClose={close} onSend={(body) => act('extras', body)} />
        ) : open === 'finish' ? (
          <FinishSheet booking={booking} isTraining={isTraining} isVet={isVet} onClose={close} onSend={(body) => act('finish', body)} />
        ) : open === 'health' ? (
          <HealthSheet at={at} onClose={close} pet={booking.pet.name} trialsAt={isTraining ? `${path}/training/bookings/${id}/trials` : undefined} />
        ) : open === 'cash' ? (
          <Sheet onClose={close} title={`Did you get ${rupees(booking.duePaise)}?`}>
            <Text tone="muted">Say yes only when the money is in your hand. The owner then sees the bill as paid.</Text>
            <Button busy={busy} icon={IndianRupee} label={`Yes, I got ${rupees(booking.duePaise)} in cash`} onPress={() => void run(() => act('cash', { amountPaise: booking.duePaise }).catch((e: unknown) => say(whyOf(e))).then(close))} />
          </Sheet>
        ) : open === 'noShow' ? (
          <Sheet onClose={close} title="Nobody came?">
            <Text tone="muted">{isLesson ? 'The lesson ends. The first one that is missed goes back to the plan, unless our team has set another number. After that a missed lesson is used up.' : `The booking ends. Of what was paid, you keep the visit fee of ${rupees(booking.visitFeePaise)}.`}</Text>
            <Button busy={busy} label="Nobody came" onPress={() => void run(() => act('no-show').catch((e: unknown) => say(whyOf(e))).then(close))} tone="danger" />
          </Sheet>
        ) : open === 'stop' ? (
          <Sheet onClose={close} title="Stop it now?">
            <Text tone="muted">Bring everyone to safety first. If someone was bitten or hurt, tell our team. Then write down what happened. {isLesson ? 'It counts as a finished lesson.' : 'It counts as finished.'}</Text>
            <Button icon={TriangleAlert} label="Tell our team" onPress={() => setOpen('problem')} tone="danger" />
            <Button label="Write it down and finish" onPress={() => setOpen('finish')} />
          </Sheet>
        ) : open === 'problem' ? (
          <ProblemSheet onClose={close} onSent={() => setOpen(isTraining && status === 'in_service' ? 'stop' : undefined)} orderId={id} path={path} />
        ) : undefined
      }
      title={booking.service.name}
    >
      <Box alert={status === 'requested'}>
        <Row>
          <Fill><Strong>{showTime(booking.startsAt)}</Strong></Fill>
          <Tag label={bookingWords[status]} tone={toneOf(status)} />
        </Row>
        <Text tone="muted">{placeWords[booking.place]}</Text>
        {booking.replyBy && <Text tone="danger">{timeLeft(booking.replyBy, now)} to answer. After that it is declined by itself.</Text>}
        {booking.refusalReason && <Text>{refusalWords[booking.refusalReason]}</Text>}
        {booking.cancelReason ? <Text tone="muted">{booking.cancelReason}</Text> : null}
        {status === 'requested' && (
          <>
            <Button busy={busy} label="Accept" onPress={() => tap('confirm')} />
            <Button label="Decline" onPress={() => setOpen('decline')} tone="danger" />
          </>
        )}
        {status === 'confirmed' && <Button label="The pet is here" onPress={() => setOpen('checkIn')} />}
        {status === 'checked_in' && (
          <>
            <Button busy={busy} label="Start" onPress={() => tap('start')} />
            <Button label="It is not safe to go on" onPress={() => setOpen('refuse')} tone="danger" />
          </>
        )}
        {status === 'in_service' && <Button label="Finish" onPress={() => setOpen('finish')} />}
        {status === 'in_service' && isTraining && <Button label="It is not safe to go on" onPress={() => setOpen('stop')} tone="danger" />}
        {booking.duePaise > 0 && (isHere || status === 'completed') && <Button icon={IndianRupee} label={`Take ${rupees(booking.duePaise)} in cash`} onPress={() => setOpen('cash')} tone="soft" />}
      </Box>

      <Box>
        <PetLine pet={booking.pet} />
        {booking.reason ? <Text>{booking.reason}</Text> : null}
        <Photos photos={booking.photos} />
        {booking.canReadHealth ? (
          <Button icon={FileHeart} label="See the health records" onPress={() => setOpen('health')} tone="soft" />
        ) : (
          isOpen(status) && <Text size="caption" tone="muted">The owner has not shared the health records. They can do so on the page of the pet.</Text>
        )}
      </Box>
      {isTraining && <VisitPlan booking={booking} onWrite={() => setOpen('plan')} path={path} />}
      <Customer address={booking.address} customer={booking.customer} isNew={status === 'requested'} />
      {status === 'requested' && booking.area !== '' && !booking.address && <Text size="caption" tone="muted">At home in {booking.area}. You see the address after you accept.</Text>}

      <Heading>Bill</Heading>
      <Box>
        {booking.lines.filter((line) => line.status !== 'rejected').map((line) => (
          <Line key={line.id} name={line.status === 'proposed' ? `${line.name} (waits for the owner)` : line.name} value={rupees(line.amountPaise)} />
        ))}
        <Line name="Total" strong value={rupees(booking.totalPaise)} />
        {booking.paidOnlinePaise > 0 && <Line name="Paid online" value={rupees(booking.paidOnlinePaise)} />}
        {booking.paidCashPaise > 0 && <Line name="Paid in cash" value={rupees(booking.paidCashPaise)} />}
        {booking.refundPaise > 0 && <Line name="Given back" value={rupees(booking.refundPaise)} />}
        {booking.duePaise > 0 && <Line name="Still to pay" value={rupees(booking.duePaise)} />}
        {isHere && <Button icon={Plus} label="Add an extra charge" onPress={() => setOpen('extra')} tone="soft" />}
      </Box>

      {status === 'completed' && (
        <Box>
          <Strong>What you wrote</Strong>
          <Text>{booking.visitNote || 'No note.'}</Text>
          {booking.prescription ? <Text>{booking.prescription}</Text> : null}
          {booking.nextVisitOn && <Text tone="muted">Next visit: {showDay(booking.nextVisitOn)}</Text>}
          <Photos photos={[...booking.beforePhotos, ...booking.afterPhotos]} />
        </Box>
      )}
      {booking.review && <Box><Strong>{booking.review.rating} of 5 stars</Strong>{booking.review.comment ? <Text>{booking.review.comment}</Text> : null}</Box>}
      {status === 'confirmed' && Date.parse(booking.startsAt) <= now && <Link label="Nobody came" onPress={() => setOpen('noShow')} />}
      {status === 'confirmed' && <Link danger label="Cancel this booking" onPress={() => setOpen('cancel')} />}
      {(isHere || status === 'confirmed' || status === 'completed') && <Button icon={TriangleAlert} label="Report a problem" onPress={() => setOpen('problem')} tone="danger" />}
    </Page>
  )
}

/** Runs what a sheet sends and keeps the errors, by the name of the field. */
export function useSend(onSend: (body: object) => Promise<unknown>, onClose: () => void) {
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, run] = useBusy()
  const send = (body: object, wrong: Record<string, string> = {}) =>
    void run(async () => {
      setErrors(wrong)
      if (Object.keys(wrong).length) return
      try {
        await onSend(body)
        onClose()
      } catch (e) {
        setErrors({ all: whyOf(e) })
      }
    })
  const problem = (...names: string[]) => names.filter((name) => errors[name]).map((name) => <Text key={name} size="caption" tone="danger">{errors[name]}</Text>)
  return { busy, errors, problem, send }
}
export type SheetProps = { onClose: () => void; onSend: (body: object) => Promise<unknown> }

function CheckInSheet({ pet, isGrooming, onClose, onSend }: SheetProps & { pet: string; isGrooming: boolean }) {
  const [isRightPet, setRight] = useState(false)
  const [isVaccinationChecked, setVaccination] = useState(false)
  const [weight, setWeight] = useState('')
  const [skinCheck, setSkin] = useState('')
  const [beforePhotos, setPhotos] = useState<string[]>([])
  const { busy, problem, send } = useSend(onSend, onClose)
  const save = () => {
    const weightGrams = weight.trim() ? toGrams(weight) : null
    send({ beforePhotos, isRightPet, isVaccinationChecked, skinCheck, weightGrams }, {
      ...(isRightPet ? {} : { isRightPet: `Check that this is ${pet}.` }),
      ...(weightGrams === undefined ? { weightGrams: 'Enter the weight in kg, such as 12.5.' } : {}),
      ...(isGrooming && !skinCheck.trim() ? { skinCheck: 'Look at the skin before you start, and write how it is.' } : {}),
    })
  }
  return (
    <Sheet onClose={onClose} title={`${pet} is here`}>
      <Check label={`I checked that this is ${pet}`} onChange={setRight} value={isRightPet} />
      {problem('isRightPet')}
      <Check label="I checked the vaccination" onChange={setVaccination} value={isVaccinationChecked} />
      {problem('isVaccinationChecked')}
      <Input keyboardType="decimal-pad" label="Weight in kg (optional)" maxLength={7} onChangeText={setWeight} value={weight} />
      {problem('weightGrams')}
      <Input label={isGrooming ? 'How the skin looks' : 'What you see (optional)'} maxLength={500} multiline onChangeText={setSkin} value={skinCheck} />
      {problem('skinCheck')}
      <PhotoField label="Photos before you start (optional)" onChange={setPhotos} photos={beforePhotos} />
      {problem('all')}
      <Button busy={busy} label="Save" onPress={save} />
    </Sheet>
  )
}

const refusalOptions = refusalReasons.map((reason) => [reason, refusalWords[reason]] as const)
function RefuseSheet({ visitFeePaise, isLesson, onClose, onSend }: SheetProps & { visitFeePaise: number; isLesson: boolean }) {
  const [reason, setReason] = useState<RefusalReason>()
  const [note, setNote] = useState('')
  const { busy, problem, send } = useSend(onSend, onClose)
  return (
    <Sheet onClose={onClose} title="It is not safe to go on">
      <Text tone="muted">{isLesson ? 'The lesson ends and goes back to the plan of the owner.' : `The booking ends. Of what was paid, you keep the visit fee of ${rupees(visitFeePaise)}. The rest goes back to the owner.`}</Text>
      <Choices label="Why" onPress={setReason} options={refusalOptions} value={reason} />
      <Input label="What the owner should know" maxLength={300} multiline onChangeText={setNote} value={note} />
      {problem('reason', 'all')}
      <Button busy={busy} label="End the visit" onPress={() => send({ note, reason }, reason ? {} : { reason: 'Choose a reason.' })} tone="danger" />
    </Sheet>
  )
}

function ExtraSheet({ onClose, onSend }: SheetProps) {
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const { busy, problem, send } = useSend(onSend, onClose)
  const amountPaise = toPaise(amount)
  return (
    <Sheet onClose={onClose} title="Add an extra charge">
      <Text tone="muted">Do the extra work only after the owner has agreed in the app. Until then it is not on the bill.</Text>
      <Input label="What for" maxLength={80} onChangeText={setName} value={name} />
      <Input keyboardType="decimal-pad" label="Price (₹)" maxLength={8} onChangeText={setAmount} value={amount} />
      {problem('name', 'amountPaise', 'all')}
      <Button busy={busy} label="Ask the owner" onPress={() => send({ amountPaise, name }, { ...(name.trim().length < 2 ? { name: 'Say what it is for.' } : {}), ...(amountPaise ? {} : { amountPaise: 'Enter a price in rupees, such as 250.' }) })} />
    </Sheet>
  )
}

const vaccineOptions = [...vaccines.map((one) => [one, vaccineNames[one]] as const), ['', 'Another one'] as const]
function FinishSheet({ booking, isVet, isTraining, onClose, onSend }: SheetProps & { booking: PartnerBookingDto; isVet: boolean; isTraining: boolean }) {
  const [words, setWords] = useState({ batch: '', discount: '', nextVisitOn: '', prescription: '', vaccine: '', validUntil: '', visitNote: '' })
  const [hasVaccine, setHasVaccine] = useState(booking.service.type === 'vaccination')
  const [vaccine, setVaccine] = useState<Vaccine | ''>()
  const [afterPhotos, setPhotos] = useState<string[]>([])
  const { busy, problem, send } = useSend(onSend, onClose)
  const field = (name: keyof typeof words, label: string, more: Partial<Parameters<typeof Input>[0]> = {}) => (
    <Input label={label} value={words[name]} {...more} onChangeText={(next) => setWords((now) => ({ ...now, [name]: name === 'nextVisitOn' || name === 'validUntil' ? maskDate(next) : next }))} />
  )
  const date = { keyboardType: 'number-pad', maxLength: 10, placeholder: 'DD/MM/YYYY' } as const
  const waits = booking.lines.filter(({ status }) => status === 'proposed')
  const vaccineName = vaccine ? vaccineNames[vaccine] : words.vaccine
  const save = () => {
    const nextVisitOn = words.nextVisitOn ? toDay(words.nextVisitOn) : null
    const validUntil = toDay(words.validUntil)
    const discountPaise = words.discount.trim() ? toPaise(words.discount) : 0
    send(
      {
        afterPhotos, discountPaise, nextVisitOn, prescription: words.prescription, visitNote: words.visitNote,
        vaccine: hasVaccine ? { batch: words.batch, name: vaccineName, vaccine: vaccine ?? '', validUntil } : null,
      },
      {
        ...(nextVisitOn === undefined ? { nextVisitOn: 'Write the next date as day/month/year.' } : {}),
        ...(discountPaise === undefined ? { discountPaise: 'Enter the discount in rupees.' } : {}),
        ...(hasVaccine && (vaccine === undefined || vaccineName.trim().length < 2 || !words.batch.trim() || !validUntil) ? { vaccine: 'Enter the vaccine, its batch and until when it is valid.' } : {}),
      }
    )
  }
  return (
    <Sheet onClose={onClose} title={isTraining ? `Finish the ${booking.service.type}` : 'Finish the visit'}>
      {booking.pack && <Text tone="muted">1 lesson of the plan is used.</Text>}
      {waits.length > 0 && <Text tone="danger">The owner has not agreed to: {waits.map(({ name }) => name).join(', ')}. It will not be charged.</Text>}
      {field('visitNote', isVet ? 'What you found and did' : isTraining ? 'How it went, for the owner' : 'Care note for the owner', { maxLength: 3000, multiline: true })}
      {isVet && field('prescription', 'Prescription (optional)', { maxLength: 3000, multiline: true })}
      {isVet && <Check label="I gave a vaccine" onChange={setHasVaccine} value={hasVaccine} />}
      {hasVaccine && isVet && (
        <>
          <Choices label="Vaccine" onPress={setVaccine} options={vaccineOptions} value={vaccine} />
          {vaccine === '' && field('vaccine', 'Name of the vaccine', { maxLength: 120 })}
          {field('batch', 'Batch', { autoCapitalize: 'characters', maxLength: 60 })}
          {field('validUntil', 'Valid until', date)}
        </>
      )}
      {problem('vaccine')}
      {!isTraining && field('nextVisitOn', 'Next visit (optional)', date)}
      {problem('nextVisitOn')}
      <PhotoField label="Photos after (optional)" onChange={setPhotos} photos={afterPhotos} />
      {booking.totalPaise > 0 && field('discount', `Discount in ₹, if you stopped halfway. The bill is ${inForm(booking.totalPaise)}.`, { keyboardType: 'decimal-pad', maxLength: 8 })}
      {problem('discountPaise', 'prescription', 'all')}
      <Button busy={busy} label="Finish" onPress={save} />
    </Sheet>
  )
}

const kindWords = { allergy: 'Allergy', document: 'Paper', medicine: 'Medicine', vaccination: 'Vaccination' }
/** `trialsAt`: a trainer also sees how trial days in a daycare went. */
export function HealthSheet({ at, pet, trialsAt, onClose }: { at: string; pet: string; trialsAt?: string | undefined; onClose: () => void }) {
  const load = useCallback(() => api(`${at}/health`, petHealthSchema), [at])
  const { data: records, error, reload } = useLoad(load)
  return (
    <Sheet onClose={onClose} title={`Health of ${pet}`}>
      <Text size="caption" tone="muted">The owner shared this with you. Each look is written down.</Text>
      {!records && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {records?.length === 0 && <Text>Nothing is written down yet.</Text>}
      {records?.map((record) => (
        <Box key={record.id}>
          <Strong>{record.title}</Strong>
          <Text size="caption" tone="muted">
            {[kindWords[record.kind], record.happenedOn && showDay(record.happenedOn), record.validUntil && `valid until ${showDay(record.validUntil)}`, record.writtenBy ?? 'written by the owner'].filter(Boolean).join(' · ')}
          </Text>
          {record.note ? <Text>{record.note}</Text> : null}
        </Box>
      ))}
      {trialsAt && <Trials at={trialsAt} />}
    </Sheet>
  )
}
