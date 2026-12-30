import { useCallback, useState } from 'react'
import { View } from 'react-native'
import { healthCouponOfferSchema, couponAnswerSchema } from '@shared/contracts/healthcare/coupons'
import type { HealthCouponOfferDto, CouponAnswer } from '@shared/contracts/healthcare/coupons'
import { z } from 'zod'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { Button, Field, TextLink, Words, box, text, useAction } from './parts'

const offersSchema = z.array(healthCouponOfferSchema)
type Applied = CouponAnswer & { amountPaise: number }
export const useCouponState = () => useState<Applied>()
type CouponState = ReturnType<typeof useCouponState>

/** The code that counts for this amount. The server checks it again when it is booked. */
export function couponOn([applied, setApplied]: CouponState, amountPaise: number) {
  // Another price: the discount has to be asked for again.
  const now = applied?.amountPaise === amountPaise ? applied : undefined
  return { code: now?.code ?? '', discountPaise: now?.discountPaise ?? 0, setApplied }
}

const wordsOf = (offer: HealthCouponOfferDto) =>
  [
    offer.discountType === 'flat' ? `${rupees(offer.flatPaise)} off` : `${offer.percentBps / 100}% off${offer.maxDiscountPaise ? `, up to ${rupees(offer.maxDiscountPaise)}` : ''}`,
    offer.minOrderPaise > 0 && `from ${rupees(offer.minOrderPaise)}`,
    offer.isFirstOrderOnly && 'first appointment only',
  ].filter(Boolean).join(' · ')

export function CouponCard({ placeId, usedFor, amountPaise, coupon }: { placeId: string; usedFor: 'doctor' | 'care'; amountPaise: number; coupon: ReturnType<typeof couponOn> }) {
  const { busy, error, run } = useAction()
  const [typed, setTyped] = useState('')
  const load = useCallback(() => api(`/healthcare/coupons?placeId=${placeId}&usedFor=${usedFor}`, offersSchema), [placeId, usedFor])
  // Without an answer a code can still be typed.
  const offers = useLoad(load).data ?? []

  const apply = (code: string) =>
    run(async () => {
      const answer = await api('/healthcare/coupons/check', couponAnswerSchema, { body: { amountPaise, code, placeId, usedFor }, method: 'POST' })
      if (!answer.discountPaise) throw new Error(answer.message)
      coupon.setApplied({ ...answer, amountPaise })
    })

  if (coupon.discountPaise > 0) {
    return (
      <View style={box.card}>
        <Words style={text.strong}>{coupon.code}: {rupees(coupon.discountPaise)} off</Words>
        <TextLink label="Remove the coupon" onPress={() => coupon.setApplied(undefined)} />
      </View>
    )
  }
  return (
    <View style={box.card}>
      <Words style={text.strong}>Coupon</Words>
      {offers.map((offer) => (
        <View key={offer.code}>
          <Words>{offer.code}: {wordsOf(offer)}</Words>
          <TextLink label={`Use ${offer.code}`} onPress={() => { if (!busy) void apply(offer.code) }} />
        </View>
      ))}
      <Field autoCapitalize="characters" label="Coupon code" maxLength={20} onChangeText={setTyped} value={typed} />
      {error !== '' && <Words style={text.error}>{error}</Words>}
      <Button busy={busy} disabled={!typed.trim()} label="Apply" onPress={() => void apply(typed.trim())} />
    </View>
  )
}
