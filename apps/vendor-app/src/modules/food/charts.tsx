import { useState } from 'react'
import { Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import Svg, { Line, Path } from 'react-native-svg'
import { colors, fs } from '../../theme'

const HEIGHT = 96
const GAP = 2
const ROUND = 4

/** A bar that stands on the baseline, with only its top corners rounded. */
function barPath(x: number, width: number, height: number) {
  const r = Math.min(ROUND, width / 2, height)
  const top = HEIGHT - height
  return `M${x},${HEIGHT} V${top + r} Q${x},${top} ${x + r},${top} H${x + width - r} Q${x + width},${top} ${x + width},${top + r} V${HEIGHT} Z`
}

export type Bar = { key: string; label: string; value: number }

/**
 * One number for each day, as bars in one colour. Tapping a bar shows its value above the chart,
 * and every bar reads its value to a screen reader. Labels thin out when there are many bars.
 */
export function Bars({ data, format, title }: { data: Bar[]; format: (value: number) => string; title: string }) {
  const [width, setWidth] = useState(0)
  const [pickedKey, setPicked] = useState<string>()
  const max = Math.max(0, ...data.map((bar) => bar.value))
  const picked = data.find((bar) => bar.key === pickedKey)
  const slot = data.length ? width / data.length : 0
  const barWidth = Math.max(2, Math.min(26, slot - GAP * 2))
  const every = Math.ceil(data.length / 7)

  if (max === 0) return <NativeText style={styles.none}>Nothing in this period yet.</NativeText>
  return (
    <View accessibilityLabel={title} style={styles.wrap}>
      <NativeText accessibilityLiveRegion="polite" style={styles.caption}>
        {picked ? `${picked.label}: ${format(picked.value)}` : `Highest: ${format(max)}. Tap a bar for its value.`}
      </NativeText>
      <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={styles.plot}>
        {width > 0 && (
          <Svg height={HEIGHT + 1} width={width}>
            <Line stroke={colors.border} strokeWidth={1} x1={0} x2={width} y1={HEIGHT + 0.5} y2={HEIGHT + 0.5} />
            {data.map((bar, i) =>
              bar.value > 0 ? (
                <Path
                  d={barPath(i * slot + (slot - barWidth) / 2, barWidth, Math.max(3, (bar.value / max) * HEIGHT))}
                  fill={bar.key === pickedKey ? colors.deep : colors.primary}
                  key={bar.key}
                />
              ) : null
            )}
          </Svg>
        )}
        {/* The whole column is the tap target, because a thin bar is hard to hit. */}
        <View style={styles.targets}>
          {data.map((bar) => (
            <Pressable
              accessibilityLabel={`${bar.label}: ${format(bar.value)}`}
              accessibilityRole="button"
              key={bar.key}
              onPress={() => setPicked(bar.key === pickedKey ? undefined : bar.key)}
              style={styles.target}
            />
          ))}
        </View>
      </View>
      <View style={styles.labels}>
        {data.map((bar, i) => (
          <NativeText key={bar.key} numberOfLines={1} style={[styles.label, bar.key === pickedKey && styles.labelOn]}>
            {i % every === 0 || bar.key === pickedKey ? bar.label.split(' ')[0] : ''}
          </NativeText>
        ))}
      </View>
    </View>
  )
}

/** A name, a number, and a thin bar that shows its share. */
export function ShareBar({ name, value, percent, sub }: { name: string; value: string; percent: number; sub?: string }) {
  return (
    <View style={styles.share}>
      <View style={styles.shareTop}>
        <NativeText numberOfLines={1} style={styles.shareName}>{name}</NativeText>
        <NativeText style={styles.shareValue}>{value}</NativeText>
      </View>
      <View style={styles.track}>
        <View style={[styles.fillBar, { width: `${Math.max(2, Math.min(100, percent))}%` }]} />
      </View>
      {sub ? <NativeText style={styles.label}>{sub}</NativeText> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  none: { color: colors.textMuted, fontSize: fs.secondary, paddingVertical: 12 },
  caption: { color: colors.textSecondary, fontSize: fs.label, fontWeight: '600' },
  plot: { height: HEIGHT + 1 },
  targets: { flexDirection: 'row', inset: 0, position: 'absolute' },
  target: { flex: 1 },
  labels: { flexDirection: 'row' },
  label: { color: colors.textMuted, flex: 1, fontSize: fs.meta, textAlign: 'center' },
  labelOn: { color: colors.deep, fontWeight: '700' },
  share: { gap: 4 },
  shareTop: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  shareName: { color: colors.text, flex: 1, fontSize: fs.body, fontWeight: '600' },
  shareValue: { color: colors.text, fontSize: fs.secondary, fontWeight: '600' },
  track: { backgroundColor: colors.surfaceLight, borderRadius: 3, height: 6, overflow: 'hidden' },
  fillBar: { backgroundColor: colors.primary, borderRadius: 3, height: 6 },
})
