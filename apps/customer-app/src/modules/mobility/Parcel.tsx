import { useMemo, useState } from 'react'
import { View } from 'react-native'
import { z } from 'zod'
import { goodsTypeSchema } from '@shared/contracts/mobility'
import type { Place } from '@shared/contracts/mobility'
import { api } from '../../api'
import { toPhone } from '../../auth'
import { Button } from '../../ui'
import { Offers, VehicleStep } from './VehicleStep'
import { PlacePicker, cityCentre } from './Places'
import { Ends, Section, StepPage, Summary } from './Steps'
import { useBook, useOneRideOnly, usePayWay, usePickup, useQuote } from './booking'
import type { Trip } from './booking'
import { distance, duration, rupees } from './model'
import { Chip, Failed, Field, Notice, Skeleton, Words, box, icons, text } from './parts'
import { useTaxi } from './store'
import { useLoad } from './useLoad'

const goodsSchema = z.array(goodsTypeSchema)
const fetchGoods = () => api('/mobility/goods-types', goodsSchema)
const steps = ['Pickup and drop', 'Parcel details', 'Vehicle and payment']
const nameError = (name: string, who: string) => (name.trim().length < 2 ? `Enter the name of the ${who}.` : '')
const phoneError = (phone: string) => (/^[6-9]\d{9}$/.test(phone) ? '' : 'Enter a 10-digit mobile number.')

/** Sends a parcel: from where to where, what it is, and with what. */
export function SendParcel() {
  const { back, config, user } = useTaxi()
  const [step, setStep] = useState(0)
  const { pickup, setPickup, isLocating, error: placeError } = usePickup()
  const [drop, setDrop] = useState<Place>()
  const [picking, setPicking] = useState<'pickup' | 'drop'>()
  const { data: goods, error: goodsError, reload: reloadGoods } = useLoad(fetchGoods)
  const [sender, setSender] = useState({ name: user.name, phone: toPhone(user.phone) })
  const [receiver, setReceiver] = useState({ name: '', phone: '' })
  const [goodsTypeId, setGoodsTypeId] = useState('')
  const [weightSlotId, setWeightSlotId] = useState('')
  const [contents, setContents] = useState('')
  const [instructions, setInstructions] = useState('')
  const [hasTried, setHasTried] = useState(false) // what is missing shows after the first try
  const [payer, setPayer] = useState<'sender' | 'receiver'>('sender')
  const [vehicleId, setVehicleId] = useState<string>()
  const [promoCode, setPromoCode] = useState('')
  const [planId, setPlanId] = useState<string>()
  useOneRideOnly()

  const trip = useMemo<Trip | undefined>(
    () => (step === 2 && pickup && drop ? { drop, outstation: null, pickup, scheduledFor: null, service: 'parcel', stops: [] } : undefined),
    [step, pickup, drop]
  )
  const { quote, error, isFresh, refresh } = useQuote(trip, promoCode)
  const { book, busy, error: refused } = useBook(refresh)

  const type = goods?.find(({ id }) => id === goodsTypeId)
  const slot = type?.weightSlots.find(({ id }) => id === weightSlotId)
  const vehicle = quote?.vehicles.find(({ vehicleTypeId }) => vehicleTypeId === vehicleId) ?? quote?.vehicles[0]
  const weightPaise = slot?.pricePaise ?? 0
  const planPaise = config?.insurancePlans.find(({ id }) => id === planId)?.pricePaise ?? 0
  const totalPaise = vehicle ? vehicle.fare.totalPaise + weightPaise + planPaise - vehicle.discountPaise : 0
  const pay = usePayWay(vehicle?.paymentMethods, totalPaise, payer === 'receiver')

  const errors = {
    goods: type ? '' : 'Choose what you are sending.',
    receiverName: nameError(receiver.name, 'receiver'),
    receiverPhone: phoneError(receiver.phone),
    senderName: nameError(sender.name, 'sender'),
    senderPhone: phoneError(sender.phone),
    weight: !type?.weightSlots.length || slot ? '' : 'Choose the weight.',
  }
  const shown = (key: keyof typeof errors) => (hasTried ? errors[key] : '')
  const next = () => {
    if (step === 0) return setStep(1)
    setHasTried(true)
    if (Object.values(errors).every((one) => !one)) setStep(2)
  }
  const send = () => {
    if (!trip || !vehicle || !pay.way) return
    void book(trip, pay.way, {
      expectedTotalPaise: totalPaise,
      insurancePlanId: planId ?? null,
      parcel: {
        goodsTypeId,
        note: [contents.trim() && `Inside: ${contents.trim()}`, instructions.trim()].filter(Boolean).join('\n'),
        payer,
        receiverName: receiver.name.trim(),
        receiverPhone: receiver.phone,
        senderName: sender.name.trim(),
        senderPhone: sender.phone,
        weightSlotId: weightSlotId || null,
      },
      promoCode,
      vehicleTypeId: vehicle.vehicleTypeId,
    })
  }

  const person = (who: 'sender' | 'receiver', value: typeof sender, change: (value: typeof sender) => void) => (
    <View style={box.card}>
      <Field autoCapitalize="words" error={shown(`${who}Name`)} label="Name" maxLength={60} onChangeText={(name) => change({ ...value, name })} value={value.name} />
      <Field
        error={shown(`${who}Phone`)}
        keyboardType="phone-pad"
        label="Mobile number"
        onChangeText={(phone) => change({ ...value, phone: toPhone(phone) })}
        placeholder="10 digits"
        value={value.phone}
      />
    </View>
  )

  return (
    <>
      <StepPage
        error={step === 2 ? refused : ''}
        footer={
          step < 2 ? (
            <Button disabled={!pickup || !drop} icon={icons.arrow} label="Continue" onPress={next} />
          ) : (
            <Button
              busy={busy || !isFresh}
              disabled={!vehicle || !isFresh || !pay.way}
              label={vehicle ? `Send parcel · ${rupees(totalPaise)}` : 'Send parcel'}
              onPress={send}
            />
          )
        }
        onBack={() => (step ? setStep(step - 1) : back())}
        step={step}
        steps={steps}
        title="Send a parcel"
      >
        {step === 0 && (
          <Ends
            error={pickup ? '' : placeError}
            from={{ empty: isLocating ? 'Finding your location…' : 'Choose the pickup', label: 'Pickup', onPress: () => setPicking('pickup'), value: pickup?.address }}
            to={{ empty: 'Where should it go?', label: 'Drop', onPress: () => setPicking('drop'), value: drop?.address }}
          />
        )}

        {step === 1 && (
          <>
            <Section title="Sender (at the pickup)">{person('sender', sender, setSender)}</Section>
            <Section title="Receiver (at the drop)">{person('receiver', receiver, setReceiver)}</Section>
            <Section title="What are you sending?">
              {!goods && (goodsError ? <Failed error={goodsError} onRetry={() => void reloadGoods()} /> : <Skeleton height={40} width="100%" />)}
              {goods?.length === 0 && <Notice body="Please try again later." icon={icons.parcel} title="Parcels are not set up yet" />}
              <View style={[box.row, box.wrap]}>
                {goods?.map(({ id, name }) => (
                  <Chip
                    key={id}
                    label={name}
                    on={id === goodsTypeId}
                    onPress={() => {
                      setGoodsTypeId(id)
                      setWeightSlotId('')
                    }}
                  />
                ))}
              </View>
              {shown('goods') !== '' && <Words style={text.error}>{errors.goods}</Words>}
            </Section>
            {type && type.weightSlots.length > 0 && (
              <Section title="How heavy is it?">
                <View style={[box.row, box.wrap]}>
                  {type.weightSlots.map(({ id, label, pricePaise }) => (
                    <Chip key={id} label={pricePaise ? `${label} · +${rupees(pricePaise)}` : label} on={id === weightSlotId} onPress={() => setWeightSlotId(id)} />
                  ))}
                </View>
                {shown('weight') !== '' && <Words style={text.error}>{errors.weight}</Words>}
              </Section>
            )}
            <Section title="Anything the driver should know?">
              <View style={box.card}>
                <Field label="What is inside (optional)" maxLength={100} onChangeText={setContents} value={contents} />
                <Field label="Instructions for the driver (optional)" maxLength={180} multiline onChangeText={setInstructions} placeholder="Call before you arrive, gate 3" value={instructions} />
              </View>
            </Section>
          </>
        )}

        {step === 2 && (
          <>
            <VehicleStep
              chosenId={vehicle?.vehicleTypeId}
              error={error}
              extraPaise={weightPaise}
              isFresh={isFresh}
              isParcel
              none="Parcel delivery is not available for this trip yet."
              onChangePlace={() => setStep(0)}
              onPick={(id) => {
                setVehicleId(id)
                setPromoCode('')
              }}
              onRefresh={refresh}
              quote={quote}
            />
            <Section title="Who pays?">
              <View style={[box.row, box.wrap]}>
                <Chip label="Sender (me)" on={payer === 'sender'} onPress={() => setPayer('sender')} />
                <Chip label="Receiver, on delivery" on={payer === 'receiver'} onPress={() => setPayer('receiver')} />
              </View>
              {payer === 'receiver' && <Words>The receiver pays the driver in cash when the parcel is handed over.</Words>}
            </Section>
            {vehicle && (
              <Offers
                error={error}
                isFresh={isFresh}
                onPlan={setPlanId}
                onPromo={setPromoCode}
                pay={pay}
                planId={planId}
                promoCode={promoCode}
                totalPaise={totalPaise}
                vehicle={vehicle}
                weightPaise={weightPaise}
              />
            )}
            <Section title="Summary">
              <Summary
                lines={[
                  ['From', pickup?.address],
                  ['To', drop?.address],
                  ['Parcel', [type?.name, slot?.label].filter(Boolean).join(' · ')],
                  ['Receiver', `${receiver.name.trim()} · ${receiver.phone}`],
                  ['Distance', quote && `${distance(quote.distanceMeters)}, about ${duration(quote.durationMinutes)}`],
                ]}
              />
              <Words>
                You get a start code and a delivery code when a driver accepts. Give the delivery code to the receiver: the driver needs it to hand the parcel over.
              </Words>
            </Section>
          </>
        )}
      </StepPage>
      {picking && (
        <PlacePicker
          field={picking}
          key={picking}
          near={(picking === 'pickup' ? pickup : (drop ?? pickup)) ?? cityCentre}
          onClose={() => setPicking(undefined)}
          onPick={(place) => {
            if (picking === 'pickup') setPickup(place)
            else setDrop(place)
            setPicking(undefined)
          }}
        />
      )}
    </>
  )
}
