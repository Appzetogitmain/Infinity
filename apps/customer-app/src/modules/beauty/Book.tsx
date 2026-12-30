import { useCallback, useRef, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { appointmentSchema, bookVisitSchema, saleSchema, slotListSchema } from '@shared/contracts/beauty'
import type { SalonDto, ServiceCategory, SlotDto } from '@shared/contracts/beauty'
import { z } from 'zod'
import { api } from '../../api'
import { newId, rupees } from '../../kit/format'
import { AddMoney } from '../../AddMoney'
import { allowedWay, fetchWallet, usePaymentModes } from '../../kit/pay'
import { useLoad } from '../../kit/useLoad'
import { dateOf, nameOf, percent, plansFor, showWhen, toItem } from './model'
import type { Choice } from './model'
import { CouponCard, couponOn, useCouponState } from './Coupon'
import { payFirstTime } from './pay'
import { BillCard, Button, Chip, Chips, Field, Footer, Header, Option, TextLink, Words, box, text } from './parts'
import { useAction, useBeauty } from './store'
import { TimePicker } from './Times'

const salesSchema = z.array(saleSchema)
const skins = [['', 'Not sure'], ['normal', 'Normal'], ['dry', 'Dry'], ['oily', 'Oily'], ['combination', 'Combination'], ['sensitive', 'Sensitive']] as const

/** The time, a few questions about health, and how to pay. */
export function BookPage({ salon, picks }: { salon: SalonDto; picks: Choice[] }) {
  const { back, book: addresses, open, reset, user } = useBeauty()
  const { busy, error, run } = useAction()
  const [today] = useState(() => dateOf(Date.now()))
  const [slot, setSlot] = useState<SlotDto>()
  const [turn, setTurn] = useState(0)
  const [health, setHealth] = useState({ allergies: '', pastColour: '', recentTreatments: '', skinType: '' as (typeof skins)[number][0] })
  const [note, setNote] = useState('')
  const [isForChild, setChild] = useState(false)
  const [adultPresent, setAdult] = useState(false)
  const [mayKeepNotes, setKeep] = useState(false)
  const modes = usePaymentModes()
  const [chosen, setPayBy] = useState<'online' | 'salon' | 'wallet'>('salon')
  // Paying at the salon or at the door is cash.
  const isOn = (way: 'online' | 'salon' | 'wallet') => modes[way === 'salon' ? 'cash' : way]
  const payBy = allowedWay(chosen, ['salon', 'online', 'wallet'] as const, isOn)
  const [adding, setAdding] = useState(false)
  const wallet = useLoad(fetchWallet)
  const balance = wallet.data?.balancePaise
  const [isHome, setHome] = useState(false)
  const [saleId, setSale] = useState<string | null>(null)
  // A coupon is for the services, not for the way, and not together with a package.
  const servicesPaise = slot ? slot.totalPaise - (isHome ? salon.travelPaise : 0) : 0
  const coupon = couponOn(useCouponState(), servicesPaise)
  const discountPaise = saleId ? 0 : coupon.discountPaise
  const totalPaise = (slot?.totalPaise ?? 0) - discountPaise
  const isShort = payBy === 'wallet' && balance !== undefined && slot !== undefined && balance < totalPaise
  const loadSales = useCallback(() => api(`/beauty/sales?kind=plan&status=active&salonId=${salon.id}`, salesSchema), [salon.id])
  const plans = plansFor(useLoad(loadSales).data ?? [], picks)
  const place = isHome ? 'home' : 'salon'
  const address = addresses?.address
  /** The times and the price are different now. */
  const change = (set: () => void) => {
    set()
    setSlot(undefined)
    setTurn((now) => now + 1)
  }
  const services = picks.map(({ service }) => service)
  const advanceNames = services.filter(({ advanceBps }) => advanceBps > 0)
  const freeDays = Math.max(0, ...advanceNames.map(({ freeCancelDays }) => freeCancelDays))
  /** The same booking sent again has the same key, so it is never booked twice. */
  const sent = useRef({ body: '', key: '' })
  const has = (...kinds: ServiceCategory[]) => picks.some(({ service }) => kinds.includes(service.category))

  const load = useCallback(
    (date: string) =>
      api(saleId ? '/beauty/appointments/slots' : '/beauty/slots/search', slotListSchema, {
        body: { date, items: picks.map(toItem), place, saleId, salonId: salon.id }, method: 'POST',
      }),
    [picks, place, saleId, salon.id]
  )

  const book = async () => {
    if (!slot) return
    const worked = await run(async () => {
      if (isForChild && !adultPresent) throw new Error('An adult must be with the child.')
      const body = bookVisitSchema.parse({
        adultPresent, health, payBy: payBy === 'wallet' ? 'online' : payBy, isForChild, items: picks.map(toItem), mayKeepNotes, note, place, saleId, salonId: salon.id,
        address: isHome ? address : null,
        couponCode: discountPaise ? coupon.code : '',
        expectedTotalPaise: totalPaise,
        startAt: slot.startAt,
      })
      const text = JSON.stringify(body)
      if (sent.current.body !== text) sent.current = { body: text, key: newId() }
      const visit = await api('/beauty/appointments', appointmentSchema, { body, headers: { 'Idempotency-Key': sent.current.key }, method: 'POST' })
      // The time is held. A payment that is not finished can be tried again on the page of the visit.
      const problem = visit.status === 'awaiting_payment' ? await payFirstTime('appointments', visit.id, user.phone, payBy === 'wallet' ? 'wallet' : 'online') : undefined
      reset({ id: visit.id, name: 'visit', problem })
    })
    if (worked || (isForChild && !adultPresent) || (isHome && !address)) return
    setSlot(undefined)
    setTurn((now) => now + 1) // the time or the price may have changed: ask again
  }

  const advancePaise = Math.min(slot?.advancePaise ?? 0, totalPaise)
  const nowPaise = !slot ? 0 : payBy !== 'salon' ? totalPaise : advancePaise
  const later = isHome ? 'at the visit' : 'at the salon'

  return (
    <>
      <Header onBack={back} title="Book your visit" />
      <ScrollView contentContainerStyle={box.content} keyboardShouldPersistTaps="handled">
        <View style={box.card}>
          <Words style={text.title}>{salon.name}</Words>
          {picks.map((pick) => (
            <View key={pick.service.id}>
              <Words style={text.strong}>{pick.service.name}</Words>
              <Words>{nameOf(pick)} · {pick.staff?.name ?? 'Anyone who is free'}</Words>
            </View>
          ))}
        </View>
        {salon.offersHome && services.every(({ isAtHome }) => isAtHome) && (
          <View accessibilityRole="radiogroup" style={box.card}>
            <Words style={text.strong}>Where?</Words>
            <Option label="At the salon" on={!isHome} onPress={() => change(() => setHome(false))} role="radio" />
            <Option label="At my home" on={isHome} onPress={() => change(() => setHome(true))} price={salon.travelPaise ? `+ ${rupees(salon.travelPaise)} travel` : 'No travel charge'} role="radio" />
            {isHome && (
              <>
                <Words>{address ? [address.line, address.landmark, address.city].filter(Boolean).join(', ') : 'Where should we come?'}</Words>
                <TextLink label={address ? 'Change the address' : 'Add your address'} onPress={() => open({ name: 'addresses' })} />
              </>
            )}
          </View>
        )}
        {plans.length > 0 && (
          <View accessibilityRole="radiogroup" style={box.card}>
            <Words style={text.strong}>Use your package?</Words>
            {plans.map((plan) => (
              <Option
                key={plan.id}
                label={[plan.name, plan.discountBps > 0 && `${percent(plan.discountBps)} off other services`].filter(Boolean).join(' · ')}
                on={saleId === plan.id}
                onPress={() => change(() => setSale(plan.id))}
                role="radio"
              />
            ))}
            <Option label="No, pay the normal price" on={!saleId} onPress={() => change(() => setSale(null))} role="radio" />
          </View>
        )}
        <TimePicker isLong={has('bridal')} key={turn} load={load} onPick={setSlot} picked={slot} />
        {slot && (
          <>
            <View style={box.card}>
              <Words style={text.strong}>For your safety</Words>
              <Field label="Allergies (leave empty for none)" maxLength={300} onChangeText={(allergies) => setHealth({ ...health, allergies })} placeholder="Latex, ammonia" value={health.allergies} />
              {has('skin', 'makeup', 'bridal', 'laser') && (
                <>
                  <Words style={text.small}>Skin type</Words>
                  <Chips>
                    {skins.map(([id, label]) => <Chip key={label} label={label} on={health.skinType === id} onPress={() => setHealth({ ...health, skinType: id })} />)}
                  </Chips>
                  <Field label="Laser, peel or strong products lately?" maxLength={300} onChangeText={(recentTreatments) => setHealth({ ...health, recentTreatments })} value={health.recentTreatments} />
                </>
              )}
              {has('hair', 'hair_treatment') && <Field label="Hair colour or henna in the last months?" maxLength={300} onChangeText={(pastColour) => setHealth({ ...health, pastColour })} value={health.pastColour} />}
              {!has('laser') && <Option label="This visit is for a child" on={isForChild} onPress={() => setChild(!isForChild)} role="checkbox" />}
              {isForChild && <Option label="An adult will be there" on={adultPresent} onPress={() => setAdult(!adultPresent)} role="checkbox" />}
              <Option label="The salon may keep notes about my hair, skin and style" on={mayKeepNotes} onPress={() => setKeep(!mayKeepNotes)} role="checkbox" />
              <Field label="Note for the salon (optional)" maxLength={500} multiline onChangeText={setNote} value={note} {...(has('spa') ? { placeholder: 'Soft or firm pressure, or parts to leave out' } : {})} />
            </View>
            {!saleId && servicesPaise > 0 && <CouponCard amountPaise={servicesPaise} coupon={coupon} salonId={salon.id} usedFor="visit" />}
            {totalPaise > 0 && (
              <View accessibilityRole="radiogroup" style={box.card}>
                <Words style={text.strong}>How do you want to pay?</Words>
                {modes.cash && <Option label={advancePaise ? `${rupees(advancePaise)} now, the rest ${later}` : isHome ? 'At the visit' : 'At the salon'} on={payBy === 'salon'} onPress={() => setPayBy('salon')} role="radio" />}
                {modes.online && <Option label={advancePaise ? 'Everything now' : 'Online now'} on={payBy === 'online'} onPress={() => setPayBy('online')} role="radio" />}
                {modes.wallet && (
                  <Option
                    label={balance === undefined ? 'Everything from my wallet' : `Everything from my wallet (${rupees(balance)})`}
                    on={payBy === 'wallet'}
                    onPress={() => setPayBy('wallet')}
                    role="radio"
                  />
                )}
                {isShort && (
                  <>
                    <Words style={text.small}>Not enough money in your wallet.</Words>
                    <TextLink label="Add money" onPress={() => setAdding(true)} />
                  </>
                )}
                {advancePaise > 0 && (
                  <Words style={text.small}>
                    {freeDays ? `Cancel free of charge until ${freeDays} days before. After that the salon keeps the advance.` : 'If you cancel late, the salon keeps the advance.'}
                  </Words>
                )}
              </View>
            )}
            <BillCard
              lines={[
                ['Services', servicesPaise],
                ['Coupon', -discountPaise],
                ['Travel', isHome ? salon.travelPaise : 0],
                [`To pay ${later}`, nowPaise ? totalPaise - nowPaise : 0],
              ]}
              total={nowPaise ? 'To pay now' : `To pay ${later}`}
              totalPaise={nowPaise || totalPaise}
            />
          </>
        )}
      </ScrollView>
      <Footer problem={error}>
        {slot && <Words style={[text.strong, styles.when]}>{showWhen(slot.startAt, today)}</Words>}
        <Button
          busy={busy}
          disabled={!slot || isShort || (isHome && !address) || (totalPaise > 0 && !isOn(payBy))}
          label={slot ? `Book for ${rupees(totalPaise)}` : 'Choose a time'}
          onPress={() => void book()}
        />
      </Footer>
      {adding && <AddMoney onAdded={wallet.reload} onClose={() => setAdding(false)} />}
    </>
  )
}

const styles = StyleSheet.create({ when: { textAlign: 'center' } })
