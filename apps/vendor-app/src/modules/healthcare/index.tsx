import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { ambulanceKindNames, appointmentSchema, balanceSchema, featuresSchema, offerKindNames, ownedAmbulanceSchema, ownedDoctorSchema, ownedOfferSchema, ownedPlaceSchema, specialtyNames } from '@shared/contracts/healthcare'
import type { AppointmentDto, OwnedAmbulanceDto, OwnedDoctorDto, OwnedOfferDto, OwnedPlaceDto } from '@shared/contracts/healthcare'
import { Ambulance, CalendarDays, HeartPulse, House, Menu, Stethoscope } from 'lucide-react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import type { PartnerModuleProps } from '../../partners'
import { Box, Button, Card, Choices, Empty, Failed, Fill, Loading, Page, Row, SkinProvider, Strong, Tabs, Tag, Text, Thumb, Toasts, useNow } from '../../ui'
import { useLoad } from '../../useLoad'
import { useRing } from '../../useRing'
import { AmbulanceForm } from './AmbulanceForm'
import { AppointmentCard, StepSheet, useSteps } from './Appointment'
import { CallPage } from './Call'
import { ChatPage } from './Chat'
import { DoctorForm } from './DoctorForm'
import { addDays, dateOf, rupees, showDay } from './model'
import { skin, ToggleRow, useAct, useBack } from './parts'
import { OfferForm } from './OfferForm'
import { PlaceForm } from './PlaceForm'

const appointmentList = z.array(appointmentSchema)
const fetchPlaces = () => api('/healthcare/partner/places', z.array(ownedPlaceSchema))
const fetchIncoming = () => api('/healthcare/partner/incoming', appointmentList)
const fetchBalance = () => api('/healthcare/partner/balance', balanceSchema)
const fetchFeatures = () => api('/healthcare/features', featuresSchema)
const nothing = () => Promise.resolve<AppointmentDto[]>([])
const tabs = [['home', 'Home', House], ['calendar', 'Calendar', CalendarDays], ['doctors', 'Doctors', Stethoscope], ['services', 'Services', HeartPulse], ['more', 'More', Menu]] as const
type Tab = (typeof tabs)[number][0]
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

function Owner({ user, onLogout, onServices }: PartnerModuleProps) {
  const { data: places, error, reload } = useLoad(fetchPlaces, 60_000, 'healthcare-places')
  const [placeId, setPlaceId] = useState<string>()
  const [form, setForm] = useState<'edit' | 'add'>()
  const close = useCallback(() => setForm(undefined), [])
  useBack(form ? close : undefined)
  const account = (
    <Box>
      <Strong>Your login</Strong>
      <Text tone="muted">+91 {user.phone}</Text>
      <Button label="My services" onPress={onServices} tone="soft" />
      <Button label="Log out" onPress={onLogout} tone="soft" />
    </Box>
  )
  if (!places) return <Page title="Healthcare">{error ? <><Failed error={error} onRetry={() => void reload()} />{account}</> : <Loading />}</Page>

  const saved = async (id: string) => {
    await reload()
    setPlaceId(id)
    close()
  }
  const place = places.find(({ id }) => id === placeId) ?? places[0]
  if (!place) return <PlaceForm onDone={saved} user={user}>{account}</PlaceForm>
  if (form) return <PlaceForm onBack={close} onDone={saved} place={form === 'edit' ? place : undefined} user={user} />
  return <Clinic key={place.id} onChoose={setPlaceId} onForm={setForm} place={place} places={places} reload={reload}>{account}</Clinic>
}

function Clinic({ place, places, reload, onChoose, onForm, children }: {
  place: OwnedPlaceDto
  places: OwnedPlaceDto[]
  reload: () => Promise<void>
  onChoose: (id: string) => void
  onForm: (form: 'edit' | 'add') => void
  children: ReactNode
}) {
  const now = useNow()
  const today = dateOf(now)
  const [tab, setTab] = useState<Tab>('home')
  const [picked, setPicked] = useState(today)
  const [doctorForm, setDoctorForm] = useState<{ doctor?: OwnedDoctorDto }>()
  const closeDoctor = useCallback(() => setDoctorForm(undefined), [])
  const [offerForm, setOfferForm] = useState<{ offer?: OwnedOfferDto }>()
  const closeOffer = useCallback(() => setOfferForm(undefined), [])
  const [ambulanceForm, setAmbulanceForm] = useState<{ ambulance?: OwnedAmbulanceDto }>()
  const closeAmbulance = useCallback(() => setAmbulanceForm(undefined), [])
  const [calling, setCalling] = useState<AppointmentDto>()
  const leaveCall = useCallback(() => setCalling(undefined), [])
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
  // For all clinics of the owner, so none is missed while another one is open.
  const incoming = useLoad(places.some(({ status }) => status === 'approved') ? fetchIncoming : nothing, 5000)
  const balance = useLoad(fetchBalance, 60_000)
  const asked = incoming.data ?? []
  /** Requests whose sound was switched off. A new one rings again. */
  const [quiet, setQuiet] = useState<readonly string[]>([])
  const isRinging = asked.some(({ id }) => !quiet.includes(id))
  // Never over the voice of a patient.
  useRing(isRinging && !calling, RING)

  const refresh = () => Promise.all([reload(), doctors.reload(), offers.reload(), ambulances.reload(), day.reload(), incoming.reload(), balance.reload()])
  const steps = useSteps(refresh)
  if (calling) {
    const Room = calling.mode === 'chat' ? ChatPage : CallPage
    return <Room one={calling} onLeave={() => { leaveCall(); void refresh() }} />
  }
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
  const card = (one: AppointmentDto) => <AppointmentCard busy={steps.busy} hasChat={features?.chat ?? false} hasRecords={features?.records ?? false} key={one.id} now={now} onCall={setCalling} onAsk={steps.onAsk} onStep={steps.onStep} one={one} />
  const live = ['confirmed', 'arrived']
  const shown = day.isLoading ? undefined : day.data?.filter(({ status }) => tab === 'calendar' || live.includes(status))
  return (
    <Page
      onRefresh={refresh}
      overlay={steps.asked && <StepSheet asked={steps.asked} busy={steps.busy} onClose={steps.close} onStep={steps.onStep} />}
      tabs={<Tabs badges={{ home: asked.length }} onChange={setTab} tabs={tabs} value={tab} />}
      title={place.name}
    >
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
          {isRinging && <Button label="Stop the sound" onPress={() => setQuiet(asked.map(({ id }) => id))} tone="soft" />}
          {asked.map((one) => <Fill key={one.id}>{places.length > 1 && <Text tone="muted">{one.place.name}</Text>}{card(one)}</Fill>)}
        </Card>
      )}
      {tab === 'calendar' && (
        <Choices inBar label="Day" onPress={setPicked} options={Array.from({ length: 31 }, (_, i) => addDays(today, i - 1)).map((one) => [one, showDay(one, today)] as const)} value={picked} />
      )}
      {(tab === 'home' || tab === 'calendar') && (
        shown ? shown.length ? shown.map(card) : <Empty icon={CalendarDays}>{tab === 'home' ? 'No confirmed appointments for the rest of today.' : 'No appointments on this day.'}</Empty>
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
          {balance.data && (
            <Box>
              <Strong>Your balance: {rupees(balance.data.balancePaise)}</Strong>
              <Text tone="muted">Online payments less our commission. Below zero is commission on fees you collected yourself.</Text>
            </Box>
          )}
          <Button label="Add another clinic" onPress={() => onForm('add')} tone="soft" />
          {children}
        </>
      )}
    </Page>
  )
}
