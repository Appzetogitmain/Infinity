import { Fragment, useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { View } from 'react-native'
import { ambulanceKindNames, appointmentSchema, balanceSchema, featuresSchema, offerKindNames, ownedAmbulanceSchema, ownedDoctorSchema, ownedOfferSchema, ownedPlaceSchema, specialtyNames } from '@shared/contracts/healthcare'
import type { AppointmentDto, OwnedAmbulanceDto, OwnedDoctorDto, OwnedOfferDto, OwnedPlaceDto, PartnerStep } from '@shared/contracts/healthcare'
import { Ambulance, CalendarDays, HeartPulse, House, Menu, Stethoscope } from 'lucide-react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import type { PartnerModuleProps } from '../../partners'
import { Box, Button, Card, Choices, Empty, Failed, Fill, Heading, Loading, Page, Row, SkinProvider, Strong, Tabs, Tag, Text, Thumb, Toasts, useNow } from '../../ui'
import { useLoad } from '../../useLoad'
import { useRing } from '../../useRing'
import { AmbulanceForm } from './AmbulanceForm'
import { AppointmentCard, StepSheet, sendStep, useSteps } from './Appointment'
import { BookingPopup } from './BookingPopup'
import { CallPage } from './Call'
import { ChatPage } from './Chat'
import { DoctorForm } from './DoctorForm'
import { fetchHistory, HistoryPage } from './History'
import { HomeBackdrop, HomeHeader, HomeHero, QuickActions } from './Home'
import { useIncoming } from './incoming'
import { addDays, dateOf, groupBookings, refusal, rupees, showDay } from './model'
import { skin, ToggleRow, useAct, useBack } from './parts'
import { OfferForm } from './OfferForm'
import { PatientPage } from './Patient'
import { PlaceForm } from './PlaceForm'
import { WithdrawPage } from './Withdraw'

const appointmentList = z.array(appointmentSchema)
const fetchPlaces = () => api('/healthcare/partner/places', z.array(ownedPlaceSchema))
const fetchBalance = () => api('/healthcare/partner/balance', balanceSchema)
const fetchFeatures = () => api('/healthcare/features', featuresSchema)
const tabs = [['home', 'Home', House], ['calendar', 'Calendar', CalendarDays], ['doctors', 'Doctors', Stethoscope], ['services', 'Services', HeartPulse], ['more', 'More', Menu]] as const
type Tab = (typeof tabs)[number][0]
/** Past bookings on the first page before "Show more". */
const PAST = 10
/** Long, short, long, and again. */
const RING = [0, 800, 500, 800, 500]
const approvalWords = { approved: ['Checked', 'success'], pending: ['Being checked', 'warning'], rejected: ['Rejected', 'danger'] } as const

/** Healthcare & Medical (M06) for the owner of a clinic or hospital. */
export function HealthcarePartner(props: PartnerModuleProps) {
  return (
    <SkinProvider value={skin}>
      <Toasts>
        <Owner {...props} />
      </Toasts>
    </SkinProvider>
  )
}

/** Finds the clinics and shows what fits. A new booking of any clinic comes up over all of it. */
function Owner({ user, onLogout, onServices }: PartnerModuleProps) {
  const { data: places, error, reload } = useLoad(fetchPlaces, 60_000, 'healthcare-places')
  const [placeId, setPlaceId] = useState<string>()
  const [form, setForm] = useState<'edit' | 'add'>()
  const close = useCallback(() => setForm(undefined), [])
  useBack(form ? close : undefined)
  const [calling, setCalling] = useState<AppointmentDto>()
  const incoming = useIncoming(places?.some(({ status }) => status === 'approved') ?? false)
  const { act, busy } = useAct()
  /** Goes up with every answer, so the open clinic reads its day again. */
  const [answers, setAnswers] = useState(0)
  /** The day that was opened from a popup. */
  const [jump, setJump] = useState<{ placeId: string; date: string; turn: number }>()
  // Never over the voice of a patient.
  useRing(incoming.fresh.length > 0 && !calling, RING)
  const answer = async (one: AppointmentDto, step: PartnerStep, done: string) => {
    const worked = await act(async () => {
      await sendStep(one, step)
      incoming.remove(one)
      setAnswers((now) => now + 1)
    }, done)
    // The patient may have cancelled it in the meantime.
    if (!worked) void incoming.reload()
    return worked
  }
  const account = (
    <Box>
      <Strong>Your login</Strong>
      <Text tone="muted">+91 {user.phone}</Text>
      <Button label="My services" onPress={onServices} tone="soft" />
      <Button label="Log out" onPress={onLogout} tone="soft" />
    </Box>
  )
  const page = () => {
  if (!places) return <Page title="Healthcare">{error ? <><Failed error={error} onRetry={() => void reload()} />{account}</> : <Loading />}</Page>

  const saved = async (id: string) => {
    await reload()
    setPlaceId(id)
    close()
  }
  const place = places.find(({ id }) => id === placeId) ?? places[0]
  if (!place) return <PlaceForm onDone={saved} user={user}>{account}</PlaceForm>
  if (form) return <PlaceForm onBack={close} onDone={saved} place={form === 'edit' ? place : undefined} user={user} />
  const opened = jump?.placeId === place.id ? jump : undefined
  return <Clinic answers={answers} calling={calling} incoming={incoming} key={`${place.id}-${opened?.turn ?? 0}`} onCalling={setCalling} onChoose={(id) => { setJump(undefined); setPlaceId(id) }} onForm={setForm} place={place} places={places} reload={reload} startDate={opened?.date}>{account}</Clinic>
  }
  const { next } = incoming
  return (
    <View style={{ flex: 1 }}>
      {page()}
      {next && !calling && (
        <BookingPopup
          busy={busy}
          key={`${next.id}-${incoming.isRejecting}`}
          more={incoming.fresh.length - 1}
          onAccept={() => answer(next, { to: 'confirmed' }, 'Booking accepted.')}
          onClose={() => incoming.putAway(next)}
          onReject={(reason) => answer(next, { reason, to: refusal(next.status) }, 'Booking rejected. The patient sees your reason.')}
          onView={() => {
            incoming.putAway(next)
            close()
            setPlaceId(next.place.id)
            setJump((now) => ({ date: dateOf(next.startAt), placeId: next.place.id, turn: (now?.turn ?? 0) + 1 }))
          }}
          one={next}
          startWithReason={incoming.isRejecting}
          withPlace={(places?.length ?? 0) > 1}
        />
      )}
    </View>
  )
}

function Clinic({ place, places, incoming, answers, calling, startDate, reload, onCalling, onChoose, onForm, children }: {
  place: OwnedPlaceDto
  places: OwnedPlaceDto[]
  incoming: ReturnType<typeof useIncoming>
  /** Goes up when a popup was answered. */
  answers: number
  calling: AppointmentDto | undefined
  /** Opens the calendar on this day. */
  startDate: string | undefined
  onCalling: (one: AppointmentDto | undefined) => void
  reload: () => Promise<void>
  onChoose: (id: string) => void
  onForm: (form: 'edit' | 'add') => void
  children: ReactNode
}) {
  const now = useNow()
  const today = dateOf(now)
  const [tab, setTab] = useState<Tab>(startDate ? 'calendar' : 'home')
  const [picked, setPicked] = useState(startDate ?? today)
  const [doctorForm, setDoctorForm] = useState<{ doctor?: OwnedDoctorDto }>()
  const closeDoctor = useCallback(() => setDoctorForm(undefined), [])
  const [offerForm, setOfferForm] = useState<{ offer?: OwnedOfferDto }>()
  const closeOffer = useCallback(() => setOfferForm(undefined), [])
  const [ambulanceForm, setAmbulanceForm] = useState<{ ambulance?: OwnedAmbulanceDto }>()
  const closeAmbulance = useCallback(() => setAmbulanceForm(undefined), [])
  const [patient, setPatient] = useState<AppointmentDto>()
  const closePatient = useCallback(() => setPatient(undefined), [])
  const [isInHistory, setInHistory] = useState(false)
  const closeHistory = useCallback(() => setInHistory(false), [])
  const [isWithdrawing, setWithdrawing] = useState(false)
  const closeWithdraw = useCallback(() => setWithdrawing(false), [])
  const leaveCall = useCallback(() => onCalling(undefined), [onCalling])
  useBack(calling ? leaveCall : doctorForm ? closeDoctor : offerForm ? closeOffer : ambulanceForm ? closeAmbulance : undefined)
  const features = useLoad(fetchFeatures, 0, 'healthcare-features').data
  const { act, busy: saving } = useAct()
  const isApproved = place.status === 'approved'
  const base = `/healthcare/partner/places/${place.id}`
  const date = tab === 'calendar' ? picked : today

  const doctors = useLoad(useCallback(() => api(`${base}/doctors`, z.array(ownedDoctorSchema)), [base]), 60_000)
  const offers = useLoad(useCallback(() => api(`${base}/offers`, z.array(ownedOfferSchema)), [base]), 60_000)
  const ambulances = useLoad(useCallback(() => api(`${base}/ambulances`, z.array(ownedAmbulanceSchema)), [base]), 60_000)
  const day = useLoad(useCallback(() => api(`${base}/appointments?date=${date}&limit=200`, appointmentList), [base, date]), 20_000)
  /** The latest of all days, for the first page. */
  const bookings = useLoad(useCallback(() => api(`${base}/appointments?limit=200`, appointmentList), [base]), 30_000)
  const [past, setPast] = useState(PAST)
  const balance = useLoad(fetchBalance, 60_000)
  const earned = useLoad(useCallback(() => fetchHistory(place.id, { from: today, to: today }), [place.id, today]), 60_000)
  const readDay = day.reload
  const readBookings = bookings.reload
  useEffect(() => {
    if (!answers) return
    void readDay()
    void readBookings()
  }, [answers, readBookings, readDay])
  const { asked } = incoming
  const refresh = () => Promise.all([reload(), doctors.reload(), offers.reload(), ambulances.reload(), day.reload(), bookings.reload(), incoming.reload(), balance.reload(), earned.reload()])
  const steps = useSteps(refresh)
  if (calling) {
    const Room = calling.mode === 'chat' ? ChatPage : CallPage
    return <Room one={calling} onLeave={() => { leaveCall(); void refresh() }} />
  }
  if (patient) return <PatientPage onBack={() => { closePatient(); void refresh() }} one={patient} />
  if (isWithdrawing) return <WithdrawPage onBack={() => { closeWithdraw(); void balance.reload() }} />
  // Under the payout page, which goes back to it.
  if (isInHistory) return <HistoryPage onBack={closeHistory} onWithdraw={() => setWithdrawing(true)} placeId={place.id} placeName={place.name} />
  if (ambulanceForm) {
    return <AmbulanceForm ambulance={ambulanceForm.ambulance} onBack={closeAmbulance} onDone={async () => { await ambulances.reload(); closeAmbulance() }} phone={place.phone} placeId={place.id} />
  }
  if (offerForm) {
    return <OfferForm offer={offerForm.offer} onBack={closeOffer} onDone={async () => { await offers.reload(); closeOffer() }} placeId={place.id} />
  }
  if (doctorForm) {
    return <DoctorForm doctor={doctorForm.doctor} onBack={closeDoctor} onDone={async () => { await doctors.reload(); closeDoctor() }} placeId={place.id} />
  }

  const update = (body: object) => void act(async () => { await api(base, ownedPlaceSchema, { body, method: 'PATCH' }); await reload() }, 'Saved.')
  const card = (one: AppointmentDto) => <AppointmentCard busy={steps.busy} hasChat={features?.chat ?? false} hasRecords={features?.records ?? false} key={one.id} now={now} onCall={onCalling} onPatient={setPatient} onAsk={steps.onAsk} onStep={steps.onStep} one={one} />
  const shown = day.isLoading ? undefined : day.data
  const groups = bookings.data && groupBookings(bookings.data, shown ?? [], now)
  return (
    <Page
      backdrop={tab === 'home' ? <HomeBackdrop /> : undefined}
      header={tab === 'home' ? <HomeHeader onChanged={reload} place={place} /> : undefined}
      key={tab}
      onRefresh={refresh}
      overlay={steps.asked && <StepSheet asked={steps.asked} busy={steps.busy} onClose={steps.close} onStep={steps.onStep} />}
      tabs={<Tabs badges={{ home: asked.length }} onChange={setTab} tabs={tabs} value={tab} />}
      title={place.name}
    >
      {tab === 'home' && (
        <>
          <HomeHero earnedPaise={earned.isLoading ? undefined : earned.data?.totals.earnedPaise} list={day.isLoading ? undefined : day.data} onHistory={() => setInHistory(true)} place={place} />
          <QuickActions onOpen={(page) => (page === 'addDoctor' ? setDoctorForm({}) : page === 'addService' ? setOfferForm({}) : page === 'doctors' ? setTab('doctors') : onForm('edit'))} />
        </>
      )}
      {places.length > 1 && <Choices label="Clinic" onPress={onChoose} options={places.map(({ id, name }) => [id, name] as const)} value={place.id} />}
      {!isApproved && (
        <Box alert={place.status === 'rejected'}>
          <Strong>{place.status === 'rejected' ? 'Please correct your details' : 'We are checking your clinic'}</Strong>
          <Text tone={place.status === 'rejected' ? 'danger' : 'muted'}>{place.status === 'rejected' ? place.rejectionReason : 'Patients can book once an admin approves it. You can add your doctors now.'}</Text>
          <Button label="Change the details" onPress={() => onForm('edit')} tone="soft" />
        </Box>
      )}

      {tab === 'home' && asked.length > 0 && (
        <Card title={`New requests (${asked.length})`}>
          {asked.map((one) => <Fill key={one.id}>{places.length > 1 && <Text tone="muted">{one.place.name}</Text>}{card(one)}</Fill>)}
        </Card>
      )}
      {tab === 'calendar' && (
        <Choices inBar label="Day" onPress={setPicked} options={Array.from({ length: 31 }, (_, i) => addDays(today, i - 1)).map((one) => [one, showDay(one, today)] as const)} value={picked} />
      )}
      {tab === 'home' && (
        !groups ? bookings.error ? <Failed error={bookings.error} onRetry={() => void bookings.reload()} /> : <Loading />
        : groups.every(([, list]) => !list.length) ? asked.length > 0 ? null : <Empty icon={CalendarDays}>No bookings yet. They show here as soon as a patient books.</Empty>
        : groups.map(([name, list]) => list.length > 0 && (
          <Fragment key={name}>
            <Heading>{`${name} (${list.length})`}</Heading>
            {(name === 'Past' ? list.slice(0, past) : list).map(card)}
            {name === 'Past' && (list.length > past
              ? <Button label="Show more" onPress={() => setPast(past + PAST)} tone="soft" />
              : <Button label="History & Earnings" onPress={() => setInHistory(true)} tone="soft" />)}
          </Fragment>
        ))
      )}
      {tab === 'calendar' && (
        shown ? shown.length ? shown.map(card) : <Empty icon={CalendarDays}>No appointments on this day.</Empty>
        : day.error ? <Failed error={day.error} onRetry={() => void day.reload()} /> : <Loading />
      )}

      {tab === 'doctors' && (
        <>
          <Button label="Add a doctor" onPress={() => setDoctorForm({})} />
          {!doctors.data ? doctors.error ? <Failed error={doctors.error} onRetry={() => void doctors.reload()} /> : <Loading />
          : doctors.data.length === 0 ? <Empty icon={Stethoscope}>Add every doctor with their registration number. An admin checks each one.</Empty>
          : doctors.data.map((doctor) => (
            <Box key={doctor.id} onPress={() => setDoctorForm({ doctor })}>
              <Row>
                <Thumb icon={Stethoscope} image={doctor.photo && photoUrl(doctor.photo)} size={52} />
                <Fill>
                  <Strong>{doctor.name}</Strong>
                  <Text size="caption" tone="muted">{doctor.specialties.map((one) => specialtyNames[one]).join(', ')}</Text>
                  <Text size="caption" tone="muted">{rupees(doctor.feePaise)} · {doctor.minutes} min{doctor.isActive ? '' : ' · Switched off'}</Text>
                  {!doctor.photo && <Text size="caption" tone="danger">No photo yet. Tap to add one.</Text>}
                </Fill>
                <Tag label={approvalWords[doctor.status][0]} tone={approvalWords[doctor.status][1]} />
              </Row>
            </Box>
          ))}
        </>
      )}

      {tab === 'services' && (
        <>
          <Text tone="muted">Care at home, such as a nurse or physiotherapy, and health check-up packages.</Text>
          <Button label="Add a service" onPress={() => setOfferForm({})} />
          {!offers.data ? offers.error ? <Failed error={offers.error} onRetry={() => void offers.reload()} /> : <Loading />
          : offers.data.length === 0 ? <Empty icon={HeartPulse}>Patients can book a service after an admin has checked it.</Empty>
          : offers.data.map((offer) => (
            <Box key={offer.id} onPress={() => setOfferForm({ offer })}>
              <Row>
                <Fill>
                  <Strong>{offer.name}</Strong>
                  <Text size="caption" tone="muted">{offerKindNames[offer.kind]}</Text>
                  <Text size="caption" tone="muted">{rupees(offer.pricePaise)} · {offer.minutes} min{offer.isActive ? '' : ' · Switched off'}</Text>
                </Fill>
                <Tag label={approvalWords[offer.status][0]} tone={approvalWords[offer.status][1]} />
              </Row>
            </Box>
          ))}
          <Text tone="muted">Ambulances. Patients nearby see the number and call it themselves.</Text>
          <Button label="Add an ambulance" onPress={() => setAmbulanceForm({})} tone="soft" />
          {!ambulances.data ? ambulances.error ? <Failed error={ambulances.error} onRetry={() => void ambulances.reload()} /> : <Loading />
          : ambulances.data.length === 0 ? <Empty icon={Ambulance}>No ambulances yet.</Empty>
          : ambulances.data.map((ambulance) => (
            <Box key={ambulance.id} onPress={() => setAmbulanceForm({ ambulance })}>
              <Row>
                <Fill>
                  <Strong>{ambulanceKindNames[ambulance.kind]}</Strong>
                  <Text size="caption" tone="muted">{ambulance.registrationNumber} · {ambulance.phone}{ambulance.isActive ? '' : ' · Switched off'}</Text>
                </Fill>
                <Tag label={approvalWords[ambulance.status][0]} tone={approvalWords[ambulance.status][1]} />
              </Row>
            </Box>
          ))}
        </>
      )}

      {tab === 'more' && (
        <>
          <Box>
            <ToggleRow disabled={saving} note="Off: patients see the clinic but cannot book." onChange={(isTakingBookings) => update({ isTakingBookings })} title="Takes bookings" value={place.isTakingBookings} />
            <ToggleRow disabled={saving} note="Off: you accept or reject each request." onChange={(autoConfirm) => update({ autoConfirm })} title="Confirm bookings by itself" value={place.autoConfirm} />
          </Box>
          <Box>
            <Strong>History & Earnings</Strong>
            <Text tone="muted">Past appointments with the fee, our commission and what you earned.</Text>
            <Button label="Open history" onPress={() => setInHistory(true)} tone="soft" />
          </Box>
          {balance.data && (
            <Box>
              <Strong>Your balance: {rupees(balance.data.balancePaise)}</Strong>
              <Text tone="muted">Online payments less our commission. Below zero is commission on fees you collected yourself.</Text>
              <Button label="Withdraw" onPress={() => setWithdrawing(true)} tone="soft" />
            </Box>
          )}
          <Button label="Add another clinic" onPress={() => onForm('add')} tone="soft" />
          {children}
        </>
      )}
    </Page>
  )
}
