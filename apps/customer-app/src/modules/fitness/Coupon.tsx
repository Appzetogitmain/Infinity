import { useState } from 'react'
import { View } from 'react-native'
import { couponQuoteSchema } from '@shared/contracts/fitness/services'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { messageOf } from '../../kit/useLoad'
import { box, Btn, Field, text, Words } from './parts'

export type Discount = { code: string; discountPaise: number }
export const noDiscount: Discount = { code: '', discountPaise: 0 }

/** A code the customer types before paying. The server checks it again with the order. */
export function CouponField({ venueId, pricePaise, value, onChange }: { venueId: string; pricePaise: number; value: Discount; onChange: (next: Discount) => void }) {
  const [typed, setTyped] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const apply = async () => {
    setBusy(true)
    setError('')
    try {
      const code = typed.trim().toUpperCase()
      const { discountPaise } = await api(`/fitness/coupons/quote?code=${encodeURIComponent(code)}&venueId=${venueId}&pricePaise=${pricePaise}`, couponQuoteSchema)
      onChange({ code, discountPaise })
    } catch (e) {
      onChange(noDiscount)
      setError(messageOf(e))
    }
    setBusy(false)
  }
  if (value.code) {
    return (
      <View style={box.between}>
        <Words>{value.code}: {rupees(value.discountPaise)} less</Words>
        <Btn label="Remove" onPress={() => onChange(noDiscount)} tone="plain" />
      </View>
    )
  }
  return (
    <View>
      <Field autoCapitalize="characters" label="Coupon (optional)" maxLength={20} onChangeText={setTyped} value={typed} />
      {error !== '' && <Words style={text.error}>{error}</Words>}
      {typed.trim().length >= 4 && <Btn busy={busy} label="Use this coupon" onPress={() => void apply()} tone="plain" />}
    </View>
  )
}
