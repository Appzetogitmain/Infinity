/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { Pressable, StyleSheet, View } from 'react-native'
import { Words, styles as shared } from '../parts'
import { Icon, Label, color } from '../ui'
import type { Delivery } from './model'

/** What is in the order. With `onToggle` the driver ticks off each line at the store. */
export function Items({
  delivery,
  ticked,
  onToggle,
}: {
  delivery: Delivery
  ticked?: ReadonlySet<number>
  onToggle?: (line: number) => void
}) {
  return delivery.items.map(({ name, detail, quantity }, i) => {
    const isTicked = ticked?.has(i) ?? false
    const line = (
      <>
        <View style={styles.quantity}>
          <Label style={styles.quantityText}>{quantity} x</Label>
        </View>
        <View style={shared.fill}>
          <Words style={styles.name}>{name}</Words>
          {detail !== '' && <Label style={shared.muted}>{detail}</Label>}
        </View>
      </>
    )
    if (!onToggle) {
      return (
        <View accessible key={i} style={styles.line}>
          {line}
        </View>
      )
    }
    return (
      <Pressable
        accessibilityLabel={`${quantity} ${name} ${detail}`}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: isTicked }}
        aria-checked={isTicked}
        key={i}
        onPress={() => onToggle(i)}
        style={styles.line}
      >
        {line}
        <View style={[styles.box, isTicked && styles.boxTicked]}>
          {isTicked && (
            <Icon size={14} source={require('../images/check.png')} tint={color.white} />
          )}
        </View>
      </Pressable>
    )
  })
}

const styles = StyleSheet.create({
  line: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 40 },
  quantity: {
    alignItems: 'center',
    backgroundColor: color.tint,
    borderRadius: 10,
    minWidth: 40,
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  quantityText: { color: color.text, fontSize: 13.5, fontWeight: '600' },
  name: { fontWeight: '600' },
  box: {
    alignItems: 'center',
    borderColor: color.line,
    borderRadius: 8,
    borderWidth: 2,
    height: 26,
    justifyContent: 'center',
    width: 26,
  },
  boxTicked: { backgroundColor: color.success, borderColor: color.success },
})
