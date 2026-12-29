import { StyleSheet, View } from 'react-native'
import type { FoodOrderDto } from '@shared/contracts/food'
import { Label } from '../../ui'
import { BillCard } from './Cart'
import { countOfSold, rupees, stepOf, stepsOf } from './model'
import { box, f, FoodMark, SectionTitle, text, Timeline, Words } from './parts'

/* The parts of one order that show while it is on its way and also afterwards. */

export function OrderItems({ order: { lines, note } }: { order: FoodOrderDto }) {
  return (
    <View>
      <SectionTitle title={`Items (${countOfSold(lines)})`} />
      <View style={styles.card}>
        {lines.map((line, i) => (
          <View key={i} style={[styles.line, i > 0 && styles.next]}>
            <FoodMark type={line.foodType} />
            <View style={box.fill}>
              <Words style={styles.name}>
                {line.quantity} × {line.name}
                {line.variantName && ` (${line.variantName})`}
              </Words>
              {line.addons.length > 0 && <Words style={text.small}>{line.addons.map((a) => a.name).join(', ')}</Words>}
            </View>
            <Label style={styles.name}>
              {rupees(line.quantity * (line.pricePaise + line.addons.reduce((sum, a) => sum + a.pricePaise * a.quantity, 0)))}
            </Label>
          </View>
        ))}
        {note !== '' && <Words>Note: {note}</Words>}
      </View>
    </View>
  )
}

export function OrderProgress({ order: { isTakeaway, status } }: { order: FoodOrderDto }) {
  const step = stepOf(status, isTakeaway)
  if (step < 0) return null // cancelled
  return (
    <View>
      <SectionTitle title="Progress" />
      <View style={styles.card}>
        <Timeline names={stepsOf(isTakeaway)} step={step} />
      </View>
    </View>
  )
}

export const OrderBill = ({ order: { bill }, total }: { order: FoodOrderDto; total: string }) => (
  <View>
    <SectionTitle title="Bill details" />
    <BillCard bill={bill} total={total} />
  </View>
)

const styles = StyleSheet.create({
  card: { borderColor: f.line, borderRadius: 20, borderWidth: 1, gap: 10, padding: 14 },
  line: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  next: { borderTopColor: f.line, borderTopWidth: 1, paddingTop: 10 },
  name: { color: f.text, fontSize: 14, fontWeight: '600' },
})
