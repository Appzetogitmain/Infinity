import { useRef, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { appointmentSchema, bookSchema } from '@shared/contracts/healthcare'
import type { DoctorDto } from '@shared/contracts/healthcare'
import { api } from '../../api'
import { newId, rupees } from '../../kit/format'
import { allowedWay, fetchWallet, payFromBalance, usePaymentModes } from '../../kit/pay'
import { useLoad } from '../../kit/useLoad'
import { dateOf, showWhen } from './model'
import { BillCard, Button, Field, Footer, Header, Option, Words, box, reasonOf, text, useAction } from './parts'
import { payOnline } from './pay'
import { useHealthcare } from './store'

type Way = 'clinic' | 'online' | 'wallet'
const ways = ['clinic', 'online', 'wallet'] as const

/** Who comes and how to pay. Only what the desk needs: the app never asks for symptoms. */
export function BookPage({ doctor, startAt }: { doctor: DoctorDto; startAt: string }) {
  const { back, reset, user } = useHealthcare()
  const { busy, error, run } = useAction()
  const [today] = useState(() => dateOf(Date.now()))
  const [name, setName] = useState(user.name)
  const [age, setAge] = useState('')
  const [phone, setPhone] = useState(user.phone)
  const [chosen, setChosen] = useState<Way>('clinic')
  const modes = usePaymentModes()
  // Paying at the clinic counts as cash.
  const isOn = (way: Way) => modes[way === 'clinic' ? 'cash' : way]
  const way = allowedWay(chosen, ways, isOn)
  const balance = useLoad(fetchWallet).data?.balancePaise
  const { feePaise } = doctor
  const isShort = way === 'wallet' && balance !== undefined && balance < feePaise
  /** The same booking sent again has the same key, so it is never booked twice. */
  const sent = useRef({ body: '', key: '' })

  const book = () =>
    run(async () => {
      const checked = bookSchema.safeParse({
        doctorId: doctor.id, expectedFeePaise: feePaise, startAt,
        patient: { age: age === '' ? undefined : Number(age), name, phone },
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
      // The time is held. A payment that is not finished can be tried again on the page of the appointment.
      if (made.status === 'awaiting_payment') {
        await (way === 'wallet' ? payFromBalance(made.id) : payOnline(made.id, user.phone)).catch((e: unknown) => { problem = reasonOf(e) })
      }
      reset({ id: made.id, name: 'appointment', problem })
    })

  const labels: Record<Way, string> = {
    clinic: 'At the clinic', online: 'Online now', wallet: balance === undefined ? 'From my wallet' : `From my wallet (${rupees(balance)})`,
  }
  return (
    <>
      <Header onBack={back} title="Book appointment" />
      <ScrollView contentContainerStyle={box.content} keyboardShouldPersistTaps="handled">
        <View style={box.card}>
          <Words style={text.strong}>{doctor.name}</Words>
          <Words>{doctor.place.name}</Words>
          <Words style={text.strong}>{showWhen(startAt, today)}</Words>
        </View>
        <View style={box.card}>
          <Words style={text.strong}>Who is the patient?</Words>
          <Field label="Name" maxLength={80} onChangeText={setName} value={name} />
          <Field keyboardType="number-pad" label="Age" maxLength={3} onChangeText={(typed) => setAge(typed.replace(/\D/g, ''))} value={age} />
          <Field keyboardType="phone-pad" label="Phone" maxLength={10} onChangeText={setPhone} value={phone} />
          <Words style={text.small}>The clinic sees only these details. Tell the doctor about the illness at the visit.</Words>
        </View>
        {feePaise > 0 && (
          <>
            <View accessibilityRole="radiogroup" style={box.card}>
              <Words style={text.strong}>How do you want to pay?</Words>
              {ways.filter(isOn).map((one) => <Option key={one} label={labels[one]} on={one === way} onPress={() => setChosen(one)} role="radio" />)}
              {isShort && <Words style={text.error}>Not enough money in your wallet. Add money there first, or pay another way.</Words>}
            </View>
            <BillCard lines={[['Consultation fee', feePaise]]} total={way === 'clinic' ? 'To pay at the clinic' : 'To pay now'} totalPaise={feePaise} />
          </>
        )}
      </ScrollView>
      <Footer problem={error}>
        <Button busy={busy} disabled={isShort || (feePaise > 0 && !isOn(way))} label="Book appointment" onPress={() => void book()} />
      </Footer>
    </>
  )
}
