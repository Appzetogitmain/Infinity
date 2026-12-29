import { useCallback, useState } from 'react'
import { StyleSheet, TextInput, View } from 'react-native'
import type { Quote } from '@shared/contracts/grocery'
import { offerSchema, type OfferDto } from '@shared/contracts/grocery/marketing'
import { z } from 'zod'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { Label } from '../../ui'
import { Press, Words, box, g, letters, text } from './parts'

const listSchema = z.array(offerSchema)

const about = ({ discountType, percentBps, flatPaise, maxDiscountPaise, minOrderPaise, isFirstOrderOnly }: OfferDto) =>
  [
    discountType === 'percent' ? `${percentBps / 100}% off` : `${rupees(flatPaise)} off`,
    discountType === 'percent' && maxDiscountPaise ? `up to ${rupees(maxDiscountPaise)}` : '',
    minOrderPaise ? `on items above ${rupees(minOrderPaise)}` : '',
    isFirstOrderOnly ? '· first order only' : '',
  ]
    .filter(Boolean)
    .join(' ')

/** The coupon of this order: the one that is on, a place to type a code, and the ones the store has today. */
export function Coupons({ storeId, code, answer, onCode }: {
  storeId: string
  code: string
  /** What the server said about `code`. Empty while it is being asked. */
  answer: Quote['coupon'] | undefined
  onCode: (code: string) => void
}) {
  const [typed, setTyped] = useState('')
  const load = useCallback(() => api(`/grocery/stores/${storeId}/coupons`, listSchema), [storeId])
  const offers = useLoad(load).data ?? []
  const apply = (next: string) => {
    onCode(next.trim().toUpperCase())
    setTyped('')
  }

  return (
    <View style={[box.card, styles.card]}>
      <Label style={styles.title}>Coupons</Label>
      {code !== '' ? (
        <View style={styles.row}>
          <View style={box.fill}>
            <Label style={styles.code}>{code}</Label>
            <Words style={answer && !answer.isApplied ? text.error : text.small}>
              {!answer ? 'Checking…' : answer.isApplied ? 'Applied to this order.' : answer.message}
            </Words>
          </View>
          <Press accessibilityLabel="Remove the coupon" onPress={() => onCode('')} style={styles.action}>
            <Label style={styles.remove}>Remove</Label>
          </Press>
        </View>
      ) : (
        <>
          <View style={styles.row}>
            <TextInput
              accessibilityLabel="Coupon code"
              autoCapitalize="characters"
              autoCorrect={false}
              cursorColor={g.green}
              maxFontSizeMultiplier={1.2}
              maxLength={20}
              onChangeText={setTyped}
              onSubmitEditing={() => typed.trim() && apply(typed)}
              placeholder="Enter a code"
              placeholderTextColor={g.muted}
              style={[letters, styles.input]}
              value={typed}
            />
            <Press accessibilityLabel="Apply the code" disabled={!typed.trim()} onPress={() => apply(typed)} style={styles.action}>
              <Label style={[styles.apply, !typed.trim() && styles.off]}>Apply</Label>
            </Press>
          </View>
          {offers.map((offer) => (
            <View key={offer.code} style={styles.row}>
              <View style={box.fill}>
                <Label style={styles.code}>{offer.code}</Label>
                <Words style={text.small}>{about(offer)}</Words>
              </View>
              <Press accessibilityLabel={`Apply ${offer.code}`} onPress={() => apply(offer.code)} style={styles.action}>
                <Label style={styles.apply}>Apply</Label>
              </Press>
            </View>
          ))}
        </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { gap: 8, padding: 12 },
  title: { color: g.text, fontSize: 15.5, fontWeight: '800', lineHeight: 21 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 44 },
  code: { color: g.text, fontSize: 13.5, fontWeight: '800' },
  input: { backgroundColor: g.lineLight, borderColor: g.line, borderRadius: 10, borderWidth: 1, color: g.text, flex: 1, fontSize: 13.5, minHeight: 44, paddingHorizontal: 12 },
  action: { justifyContent: 'center', minHeight: 44, paddingHorizontal: 6 },
  apply: { color: g.green, fontSize: 13.5, fontWeight: '800' },
  remove: { color: g.danger, fontSize: 13.5, fontWeight: '700' },
  off: { color: g.muted },
})
