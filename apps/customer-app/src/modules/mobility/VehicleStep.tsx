import { useState } from 'react'
import { View } from 'react-native'
import type { RideQuote } from '@shared/contracts/mobility'
import { Problem } from './BookRide'
import { OffersSheet, PaySheet, Tab, TabLine, Tabs, payIcons, payLabel } from './Checkout'
import { Section } from './Steps'
import { VehicleList, VehicleSkeleton } from './Vehicles'
import type { Offered, usePayWay } from './booking'
import { box, icons } from './parts'

/** The last step of a parcel and of an outstation trip: with what, and how to pay. */
export function VehicleStep({
  quote,
  error,
  isFresh,
  chosenId,
  extraPaise = 0,
  isParcel = false,
  none,
  onPick,
  onRefresh,
  onChangePlace,
}: {
  quote: RideQuote | undefined
  error: string
  isFresh: boolean
  chosenId: string | undefined
  /** Added to each fare, like the price of a weight. */
  extraPaise?: number
  isParcel?: boolean
  none: string
  onPick: (vehicleTypeId: string) => void
  onRefresh: () => Promise<void>
  onChangePlace: () => void
}) {
  return (
    <Section title="Choose a vehicle">
      {error ? (
        <Problem action="Try again" onPress={() => void onRefresh()} words={error} />
      ) : !quote ? (
        <VehicleSkeleton count={3} />
      ) : quote.vehicles.length === 0 ? (
        <Problem action="Change place" onPress={onChangePlace} words={none} />
      ) : (
        <View style={[box.card, !isFresh && { opacity: 0.5 }]}>
          <VehicleList
            chosenId={chosenId}
            isParcel={isParcel}
            onPick={onPick}
            vehicles={quote.vehicles.map((one) => ({
              ...one,
              beforePaise: one.fare.totalPaise + extraPaise,
              totalPaise: one.fare.totalPaise + extraPaise - one.discountPaise,
            }))}
          />
        </View>
      )}
    </Section>
  )
}

/** Paying and promo codes: one line that opens the two sheets. */
export function Offers({
  vehicle,
  pay,
  totalPaise,
  weightPaise = 0,
  planId,
  promoCode,
  error,
  isFresh,
  note,
  onPlan,
  onPromo,
}: {
  vehicle: Offered
  pay: ReturnType<typeof usePayWay>
  totalPaise: number
  weightPaise?: number
  planId: string | undefined
  promoCode: string
  error: string
  isFresh: boolean
  note?: string
  onPlan: (id: string | undefined) => void
  onPromo: (code: string) => void
}) {
  const [sheet, setSheet] = useState<'pay' | 'offers'>()
  const isApplied = promoCode !== '' && vehicle.discountPaise > 0
  return (
    <>
      <Tabs>
        <Tab icon={payIcons[pay.way ?? 'cash']} label={payLabel(pay.way)} onPress={() => setSheet('pay')} />
        <TabLine />
        <Tab icon={icons.coupon} isOn={isApplied} label={isApplied ? `${promoCode} applied` : 'Offers'} onPress={() => setSheet('offers')} />
      </Tabs>
      {sheet === 'pay' && (
        <PaySheet
          onClose={() => setSheet(undefined)}
          onPlan={onPlan}
          pay={pay}
          planId={planId}
          totalPaise={totalPaise}
          vehicle={vehicle}
          weightPaise={weightPaise}
          {...(note ? { note } : {})}
        />
      )}
      {sheet === 'offers' && (
        <OffersSheet
          applied={promoCode}
          error={error}
          isChecking={!isFresh}
          onApply={onPromo}
          onClose={() => {
            // A code that does not work would block the prices behind the sheet.
            if (error || !vehicle.discountPaise) onPromo('')
            setSheet(undefined)
          }}
          savedPaise={vehicle.discountPaise}
        />
      )}
    </>
  )
}
