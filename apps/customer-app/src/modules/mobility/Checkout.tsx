import { useState } from 'react'
import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'
import { Button, Icon, Label, color, themed } from '../../ui'
import type { Offered, usePayWay } from './booking'
import { linesOf, payWords, rupees } from './model'
import type { PayWay } from './model'
import { Bill, Choice, Field, Row, Sheet, Words, box, icons, text } from './parts'
import { useTaxi } from './store'

/** The rows and sheets for paying, offers and cover. All booking pages use them. */
export const payIcons: Record<PayWay, number> = { cash: icons.cash, online: icons.card, wallet: icons.wallet }

/** One row that opens a sheet. Two of them can share a line. */
export function Tab({ icon, label, isOn = false, onPress }: { icon: number; label: string; isOn?: boolean; onPress: () => void }) {
  const tint = isOn ? color.success : color.text
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.tab, pressed && styles.pressed]}>
      <Icon size={19} source={icon} tint={tint} />
      <Label style={[styles.tabText, { color: tint }]}>{label}</Label>
      <View style={styles.right}>
        <Icon size={15} source={icons.chevron} tint={color.textMuted} />
      </View>
    </Pressable>
  )
}
export const Tabs = ({ children }: { children: ReactNode }) => <View style={styles.tabs}>{children}</View>
export const TabLine = () => <View style={styles.line} />

type Pay = ReturnType<typeof usePayWay>

/** How to pay, the cover, and what the fare is made of. */
export function PaySheet({
  pay,
  vehicle,
  weightPaise = 0,
  totalPaise,
  planId,
  onPlan,
  note = 'Pay your driver in cash, from your wallet, or online by UPI or card after the ride.',
  onClose,
}: {
  pay: Pay
  vehicle: Offered
  weightPaise?: number
  totalPaise: number
  planId: string | undefined
  onPlan: (id: string | undefined) => void
  note?: string
  onClose: () => void
}) {
  const { config } = useTaxi()
  const [showsBill, setShowsBill] = useState(false)
  const plans = config?.insurancePlans ?? []
  const plan = plans.find(({ id }) => id === planId)
  return (
    <Sheet footer={<Button icon={icons.check} label="Done" onPress={onClose} />} onClose={onClose} title="Payments">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: showsBill }}
        onPress={() => setShowsBill(!showsBill)}
        style={box.between}
      >
        <View>
          <Label style={text.strong}>Total fare</Label>
          <Label style={styles.link}>{showsBill ? 'Hide the details' : 'See the details'}</Label>
        </View>
        <Label style={styles.total}>{rupees(totalPaise)}</Label>
      </Pressable>
      {showsBill && (
        <>
          <Bill
            lines={[
              ...linesOf(vehicle.fare),
              ['Weight', weightPaise],
              [plan?.name ?? 'Cover', plan?.pricePaise ?? 0],
              ['Promo code', -vehicle.discountPaise],
            ]}
            totalPaise={totalPaise}
          />
          <Words>Waiting at the pickup and a fee from an earlier cancellation can be added at the end.</Words>
        </>
      )}
      <Words>{note}</Words>
      <Label style={text.strong}>Payment method</Label>
      <View accessibilityRole="radiogroup" style={box.gap}>
        {pay.ways.map((way) => {
          const isShort = way === 'wallet' && !pay.canUse(way)
          return (
            <Choice
              disabled={isShort}
              icon={payIcons[way]}
              key={way}
              on={way === pay.way}
              onPress={() => pay.setWay(way)}
              title={
                way === 'wallet'
                  ? `Wallet ${rupees(pay.balancePaise)}${isShort ? ' (not enough)' : ''}`
                  : way === 'online'
                    ? 'UPI / Card (pay after the ride)'
                    : 'Cash'
              }
            />
          )
        })}
      </View>
      {plans.length > 0 && <Label style={text.strong}>Cover for this trip</Label>}
      {plans.map((one) => (
        <Choice
          body={one.description}
          icon={icons.cover}
          key={one.id}
          on={one.id === planId}
          onPress={() => onPlan(one.id === planId ? undefined : one.id)}
          role="checkbox"
          title={`${one.name} · ${rupees(one.pricePaise)}`}
        />
      ))}
    </Sheet>
  )
}

/** The label of the row that opens it. */
export const payLabel = (way: PayWay | undefined) => (way ? payWords[way] : 'Payment')

/** Types or picks a promo code. The prices show at once whether it works. */
export function OffersSheet({
  applied,
  savedPaise,
  error,
  isChecking,
  onApply,
  onClose,
}: {
  applied: string
  savedPaise: number
  error: string
  isChecking: boolean
  /** Empty removes the code. */
  onApply: (code: string) => void
  onClose: () => void
}) {
  const { config } = useTaxi()
  const [code, setCode] = useState('')
  const isWorking = applied !== '' && !isChecking && savedPaise > 0
  const problem = applied === '' || isChecking ? '' : error || (savedPaise > 0 ? '' : 'This code does not give a discount on this ride.')
  return (
    <Sheet onClose={onClose} title="Offers">
      {isWorking ? (
        <View style={[styles.applied, box.row]}>
          <Icon size={20} source={icons.check} tint={color.success} />
          <Words style={styles.appliedText}>
            {applied} applied, you save {rupees(savedPaise)}
          </Words>
          <Pressable accessibilityRole="button" hitSlop={10} onPress={() => onApply('')}>
            <Label style={styles.remove}>Remove</Label>
          </Pressable>
        </View>
      ) : (
        <>
          <Field
            autoCapitalize="characters"
            autoCorrect={false}
            error={problem}
            label="Promo code"
            maxLength={20}
            onChangeText={(value) => setCode(value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            placeholder="Type your code"
            value={code}
          />
          <Button busy={isChecking && applied !== ''} disabled={code.length < 3} icon={icons.check} label="Apply" onPress={() => onApply(code)} />
        </>
      )}
      {config?.promos.length === 0 && <Words>There are no offers right now.</Words>}
      {config?.promos.map((promo) => (
        <Row body={promo.description} icon={icons.coupon} key={promo.code} on={promo.code === applied} onPress={() => onApply(promo.code)} title={promo.code} />
      ))}
    </Sheet>
  )
}

const styles = themed(() => ({
  pressed: { opacity: 0.6 },
  tabs: { borderColor: color.line, borderRadius: 16, borderWidth: 1, flexDirection: 'row' },
  tab: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 9, minHeight: 46, paddingHorizontal: 12 },
  tabText: { flex: 1, fontSize: 13.5, fontWeight: '600' },
  right: { transform: [{ rotate: '-90deg' }] },
  line: { backgroundColor: color.line, marginVertical: 10, width: 1 },
  link: { color: color.brand, fontSize: 12.5, fontWeight: '600', marginTop: 2 },
  total: { color: color.text, fontSize: 26, fontWeight: '800' },
  applied: { backgroundColor: '#12A5671A', borderRadius: 16, padding: 14 },
  appliedText: { color: '#0B7A4B', flex: 1, fontWeight: '700' },
  remove: { color: color.red, fontSize: 13.5, fontWeight: '700' },
}))
