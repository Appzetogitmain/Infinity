import { useMemo, useState } from 'react'
import { View } from 'react-native'
import type { Place } from '@shared/contracts/mobility'
import { Button } from '../../ui'
import { PlacePicker, cityCentre } from './Places'
import { Counter, Ends, Section, StepPage, Summary } from './Steps'
import { Offers, VehicleStep } from './VehicleStep'
import { Slots } from './When'
import { MINUTES_AHEAD, useBook, useOneRideOnly, usePayWay, usePickup, useQuote } from './booking'
import type { Trip } from './booking'
import { distance, duration, linesOf, rupees, showDate, soonest } from './model'
import { Bill, Chip, Words, box, icons, text } from './parts'
import { useTaxi } from './store'

const steps = ['Your trip', 'Vehicle and payment']
const MAX_PEOPLE = 12
/** The server wants at least an hour between leaving and coming back. */
const MINUTES_AWAY = 75

/** A trip to another city, one way or there and back. */
export function Outstation() {
  const { back, config } = useTaxi()
  const [step, setStep] = useState(0)
  const { pickup, setPickup, isLocating, error: placeError } = usePickup()
  const [drop, setDrop] = useState<Place>()
  const [picking, setPicking] = useState<'pickup' | 'drop'>()
  const [isRound, setIsRound] = useState(false)
  const [isLater, setIsLater] = useState(false)
  const [startAt, setStartAt] = useState<Date>()
  const [chosenReturn, setReturnAt] = useState<Date>()
  const [passengers, setPassengers] = useState(1)
  const [hasTried, setHasTried] = useState(false)
  const [vehicleId, setVehicleId] = useState<string>()
  const [promoCode, setPromoCode] = useState('')
  const [planId, setPlanId] = useState<string>()
  useOneRideOnly()

  const leaveAt = isLater ? startAt : undefined
  const earliestReturn = soonest(MINUTES_AWAY, leaveAt)
  // Leaving later can make the way back too early.
  const returnAt = isRound && chosenReturn && chosenReturn >= earliestReturn ? chosenReturn : undefined
  const problem =
    !pickup || !drop
      ? 'Choose where you start and where you go.'
      : isLater && !leaveAt
        ? 'Choose when the trip starts.'
        : isRound && !returnAt
          ? 'Choose when you come back.'
          : ''

  const leaves = leaveAt?.toISOString() ?? null
  const returns = returnAt?.toISOString() ?? null
  const trip = useMemo<Trip | undefined>(
    () =>
      step === 1 && pickup && drop
        ? {
            drop,
            outstation: { passengers, returnAt: returns, tripType: returns ? 'round_trip' : 'one_way' },
            pickup,
            scheduledFor: leaves,
            service: 'outstation',
            stops: [],
          }
        : undefined,
    [step, pickup, drop, passengers, leaves, returns]
  )
  const { quote, error, isFresh, refresh } = useQuote(trip, promoCode)
  const { book, busy, error: refused } = useBook(refresh)
  const vehicle = quote?.vehicles.find(({ vehicleTypeId }) => vehicleTypeId === vehicleId) ?? quote?.vehicles[0]
  const plan = config?.insurancePlans.find(({ id }) => id === planId)
  const totalPaise = vehicle ? vehicle.fare.totalPaise + (plan?.pricePaise ?? 0) - vehicle.discountPaise : 0
  const pay = usePayWay(vehicle?.paymentMethods, totalPaise)

  const next = () => {
    setHasTried(true)
    if (!problem) setStep(1)
  }
  const go = () => {
    if (!trip || !vehicle || !pay.way) return
    void book(trip, pay.way, { expectedTotalPaise: totalPaise, insurancePlanId: planId ?? null, promoCode, vehicleTypeId: vehicle.vehicleTypeId })
  }

  return (
    <>
      <StepPage
        error={step ? refused : hasTried ? problem : ''}
        footer={
          step ? (
            <Button
              busy={busy || !isFresh}
              disabled={!vehicle || !isFresh || !pay.way}
              label={vehicle ? `Book outstation · ${rupees(totalPaise)}` : 'Book outstation'}
              onPress={go}
            />
          ) : (
            <Button disabled={!pickup || !drop} icon={icons.arrow} label="See vehicles and prices" onPress={next} />
          )
        }
        onBack={() => (step ? setStep(0) : back())}
        step={step}
        steps={steps}
        title="Outstation"
      >
        {step === 0 && (
          <>
            <Ends
              error={pickup ? '' : placeError}
              from={{ empty: isLocating ? 'Finding your location…' : 'Choose where you start', label: 'From', onPress: () => setPicking('pickup'), value: pickup?.address }}
              to={{ empty: 'Which city or place are you going to?', label: 'To', onPress: () => setPicking('drop'), value: drop?.address }}
            />
            <Section title="Trip">
              <View style={box.row}>
                <Chip label="One way" on={!isRound} onPress={() => setIsRound(false)} />
                <Chip label="Round trip" on={isRound} onPress={() => setIsRound(true)} />
              </View>
            </Section>
            <Section title="When do you leave?">
              <View style={box.row}>
                <Chip label="Now" on={!isLater} onPress={() => setIsLater(false)} />
                <Chip label="Later" on={isLater} onPress={() => setIsLater(true)} />
              </View>
              {isLater && <Slots days={7} earliest={soonest(MINUTES_AHEAD)} isHalfHours onPick={setStartAt} value={startAt} />}
            </Section>
            {isRound && (
              <Section title="When do you come back?">
                <Slots days={29} earliest={earliestReturn} isHalfHours onPick={setReturnAt} value={returnAt} />
                <Words>{returnAt ? `Back ${showDate(returnAt)}` : 'Pick a day, then a time.'}</Words>
              </Section>
            )}
            <Section title="How many people?">
              <Counter max={MAX_PEOPLE} name="people" onChange={setPassengers} value={passengers} />
            </Section>
          </>
        )}

        {step === 1 && (
          <>
            <VehicleStep
              chosenId={vehicle?.vehicleTypeId}
              error={error}
              isFresh={isFresh}
              none="No vehicle makes this trip for this many people."
              onChangePlace={() => setStep(0)}
              onPick={(id) => {
                setVehicleId(id)
                setPromoCode('')
              }}
              onRefresh={refresh}
              quote={quote}
            />
            {vehicle && (
              <>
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
                />
                <Bill
                  lines={[...linesOf(vehicle.fare), [plan?.name ?? 'Cover', plan?.pricePaise ?? 0], ['Promo code', -vehicle.discountPaise]]}
                  name="Fare"
                  totalPaise={totalPaise}
                />
              </>
            )}
            <Section title="Summary">
              <Summary
                lines={[
                  ['From', pickup?.address],
                  ['To', drop?.address],
                  ['Trip', isRound ? 'Round trip' : 'One way'],
                  ['Leave', leaveAt ? showDate(leaveAt) : 'Now'],
                  ['Back', returnAt && showDate(returnAt)],
                  ['People', String(passengers)],
                  ['Distance', quote && `${distance(quote.distanceMeters)}, about ${duration(quote.durationMinutes)}`],
                ]}
              />
              <Words style={text.small}>You pay tolls and parking to the driver.</Words>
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
