import { useRef, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { appointmentSchema, bookSchema, bookedForKinds, bookedForNames, genderNames, genders, isCall, isOnline, modeNames, patientSchema } from '@shared/contracts/healthcare'
import type { BookedFor, Gender, Patient } from '@shared/contracts/healthcare'
import { z } from 'zod'
import { api } from '../../api'
import { newId, rupees } from '../../kit/format'
import { allowedWay, fetchWallet, payFromBalance, usePaymentModes } from '../../kit/pay'
import { useLoad } from '../../kit/useLoad'
import { CouponCard, couponOn, useCouponState } from './Coupon'
import { IntakeFields, checkIntake, isEmptyIntake, noIntake, sendIntake } from './Medical'
import { dateOf, payAt, showWhen } from './model'
import { BillCard, Button, Chip, Chips, Field, Footer, Header, Option, TextLink, Words, box, reasonOf, text, useAction } from './parts'
import { payOnline } from './pay'
import { useHealthcare } from './store'
import type { Item } from './store'

type Way = 'clinic' | 'online' | 'wallet'
const ways = ['clinic', 'online', 'wallet'] as const

const fetchPatients = () => api('/healthcare/patients', z.array(patientSchema))

/** Who comes and how to pay. The problem is asked only while the server keeps medical data, and only if the customer agrees. */
export function BookPage({ item, startAt }: { item: Item; startAt: string }) {
  const { back, book: addresses, features, open, reset, user } = useHealthcare()
  const { busy, error, run } = useAction()
  const [today] = useState(() => dateOf(Date.now()))
  const [name, setName] = useState(user.name)
  const [age, setAge] = useState('')
  const [phone, setPhone] = useState(user.phone)
  const [gender, setGender] = useState<Gender>()
  const [bookedFor, setBookedFor] = useState<BookedFor>('self')
  const [isFollowUp, setFollowUp] = useState(false)
  const [intake, setIntake] = useState(noIntake)
  const [mayRead, setMayRead] = useState(false)
  // Only a help: without an answer everything is typed.
  const patients = useLoad(fetchPatients).data ?? []
  const pick = (one: Patient) => {
    setName(one.name)
    setAge(String(one.age))
    setPhone(one.phone)
    setGender(one.gender ?? undefined)
    setBookedFor(one.bookedFor ?? 'other')
  }
  const chooseFor = (next: BookedFor) => {
    setBookedFor(next)
    if (next === bookedFor) return
    // The details of one person must not go out under another.
    setName(next === 'self' ? user.name : '')
    setAge('')
    setGender(undefined)
  }
  const [agrees, setAgrees] = useState(false)
  const [chosen, setChosen] = useState<Way>('clinic')
  const modes = usePaymentModes()
  // Paying at the clinic counts as cash.
  const { mode } = item
  // Nobody can collect money in a call.
  const isOn = (way: Way) => (way === 'clinic' ? modes.cash && !isOnline(mode) : modes[way])
  const way = allowedWay(chosen, ways, isOn)
  const balance = useLoad(fetchWallet).data?.balancePaise
  const title = 'doctor' in item ? item.doctor.name : item.offer.name
  const { place } = 'doctor' in item ? item.doctor : item.offer
  const pricePaise = 'offer' in item ? item.offer.pricePaise : isOnline(mode) ? item.doctor.onlineFeePaise : item.doctor.feePaise
  const coupon = couponOn(useCouponState(), pricePaise)
  const feePaise = pricePaise - coupon.discountPaise
  const address = mode === 'home' ? addresses?.address : undefined
  const isShort = way === 'wallet' && balance !== undefined && balance < feePaise
  /** The same booking sent again has the same key, so it is never booked twice. */
  const sent = useRef({ body: '', key: '' })

  const book = () =>
    run(async () => {
      if (mode === 'home' && !address) throw new Error('Choose the address of the visit first.')
      if (!gender) throw new Error('Choose if the patient is female, male or other.')
      const told = features.records && !isEmptyIntake(intake) ? checkIntake(intake, mayRead) : undefined
      const checked = bookSchema.safeParse({
        couponCode: coupon.code, expectedFeePaise: feePaise, mode, startAt, ...(mode === 'chat' ? { consent: agrees ? 'yes' : 'no' } : {}),
        ...('doctor' in item ? { doctorId: item.doctor.id } : { offerId: item.offer.id }), ...(address ? { address } : {}),
        isFollowUp: 'doctor' in item && isFollowUp, patient: { age: age === '' ? undefined : Number(age), bookedFor, gender, name, phone },
        payBy: way === 'clinic' || feePaise === 0 ? 'clinic' : 'online',
      })
      if (!checked.success) {
        const [issue] = checked.error.issues
        throw new Error(issue!.path.includes('age') ? 'Enter the age of the patient.' : issue!.message)
      }
      const body = JSON.stringify(checked.data)
      if (sent.current.body !== body) sent.current = { body, key: newId() }
      const made = await api('/healthcare/appointments', appointmentSchema, { body: checked.data, headers: { 'Idempotency-Key': sent.current.key }, method: 'POST' })
      let problem: string | undefined
      // The appointment is made. What did not arrive can be written again on its page.
      if (told) await sendIntake(made.id, told).catch(() => { problem = 'Booked, but the details for the doctor were not saved. Please write them again below.' })
      // The time is held. A payment that is not finished can be tried again on the page of the appointment.
      if (made.status === 'awaiting_payment') {
        await (way === 'wallet' ? payFromBalance(made.id) : payOnline(made.id, user.phone)).catch((e: unknown) => { problem = [reasonOf(e), problem].filter(Boolean).join(' ') })
      }
      reset({ id: made.id, name: 'appointment', problem })
    })

  const labels: Record<Way, string> = {
    clinic: mode === 'home' ? 'At the visit' : 'At the clinic', online: 'Online now', wallet: balance === undefined ? 'From my wallet' : `From my wallet (${rupees(balance)})`,
  }
  return (
    <>
      <Header onBack={back} title="Book appointment" />
      <ScrollView contentContainerStyle={box.content} keyboardShouldPersistTaps="handled">
        <View style={box.card}>
          <Words style={text.strong}>{title}</Words>
          <Words>{modeNames[mode]} · {place.name}</Words>
          <Words style={text.strong}>{showWhen(startAt, today)}</Words>
          {isCall(mode) && <Words style={text.small}>You join the call in this app, from 10 minutes before. It is not recorded.</Words>}
          {mode === 'chat' && <Words style={text.small}>You write with the doctor in this app, from 10 minutes before.</Words>}
        </View>
        {mode === 'home' && (
          <View style={box.card}>
            <Words style={text.strong}>Where should we come?</Words>
            <Words>{address ? [address.line, address.landmark, `${address.city} ${address.pincode}`].filter(Boolean).join(', ') : 'No address yet'}</Words>
            <TextLink label={address ? 'Choose another address' : 'Choose an address'} onPress={() => open({ name: 'addresses' })} />
          </View>
        )}
        <View style={box.card}>
          <Words style={text.strong}>Who is the patient?</Words>
          {patients.length > 0 && <Chips>{patients.map((one) => <Chip key={one.name} label={one.name} on={one.name === name} onPress={() => pick(one)} />)}</Chips>}
          <Words style={text.small}>I book for</Words>
          <Chips>{bookedForKinds.map((one) => <Chip key={one} label={bookedForNames[one]} on={one === bookedFor} onPress={() => chooseFor(one)} />)}</Chips>
          <Field label="Name" maxLength={80} onChangeText={setName} value={name} />
          <Field keyboardType="number-pad" label="Age" maxLength={3} onChangeText={(typed) => setAge(typed.replace(/\D/g, ''))} value={age} />
          <Chips>{genders.map((one) => <Chip key={one} label={genderNames[one]} on={one === gender} onPress={() => setGender(one)} />)}</Chips>
          <Field keyboardType="phone-pad" label="Phone" maxLength={10} onChangeText={setPhone} value={phone} />
          <Words style={text.small}>The clinic sees these details{features.records ? '' : '. Please do not write about the illness here'}.</Words>
        </View>
        {'doctor' in item && (
          <View accessibilityRole="radiogroup" style={box.card}>
            <Words style={text.strong}>Was the patient with this doctor before?</Words>
            <Option label="No, this is the first visit" on={!isFollowUp} onPress={() => setFollowUp(false)} role="radio" />
            <Option label="Yes, this is a follow-up" on={isFollowUp} onPress={() => setFollowUp(true)} role="radio" />
          </View>
        )}
        {features.records && (
          <View style={box.card}>
            <Words style={text.strong}>Tell the doctor (optional)</Words>
            <IntakeFields agrees={mayRead} onAgree={setMayRead} onChange={setIntake} value={intake} />
          </View>
        )}
        {mode === 'chat' && <Option label="I agree that Infinity keeps the messages of this chat, encrypted. Only the clinic and I can read them." on={agrees} onPress={() => setAgrees(!agrees)} role="checkbox" />}
        {pricePaise > 0 && <CouponCard amountPaise={pricePaise} coupon={coupon} placeId={place.id} usedFor={'doctor' in item ? 'doctor' : 'care'} />}
        {feePaise > 0 && (
          <>
            <View accessibilityRole="radiogroup" style={box.card}>
              <Words style={text.strong}>How do you want to pay?</Words>
              {ways.filter(isOn).map((one) => <Option key={one} label={labels[one]} on={one === way} onPress={() => setChosen(one)} role="radio" />)}
              {isShort && <Words style={text.error}>Not enough money in your wallet. Add money there first, or pay another way.</Words>}
            </View>
            <BillCard lines={[['doctor' in item ? 'Consultation fee' : 'Price', pricePaise], ['Coupon', -coupon.discountPaise]]} total={way === 'clinic' ? `To pay ${payAt(mode)}` : 'To pay now'} totalPaise={feePaise} />
          </>
        )}
      </ScrollView>
      <Footer problem={error}>
        <Button busy={busy} disabled={isShort || (mode === 'chat' && !agrees) || (feePaise > 0 && !isOn(way))} label="Book appointment" onPress={() => void book()} />
      </Footer>
    </>
  )
}
