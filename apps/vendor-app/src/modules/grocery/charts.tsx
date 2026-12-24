import { useState } from 'react'
import { Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import Svg, { Line, Rect } from 'react-native-svg'
import { colors, fs } from '../../theme'

const HEIGHT = 96
const GAP = 2

export type Bar = { key: string; label: string; value: number }

/**
 * One number for each day, as bars in one colour. Tapping a day shows its value above the chart, and every day
 * reads its value to a screen reader. With many days only some have a label under them.
 */
export function Bars({ data, format, title }: { data: Bar[]; format: (value: number) => string; title: string }) {
  const [width, setWidth] = useState(0)
  const [pickedKey, setPicked] = useState<string>()
  const max = Math.max(0, ...data.map((bar) => bar.value))
  const picked = data.find((bar) => bar.key === pickedKey)
  const slot = data.length ? width / data.length : 0
  const barWidth = Math.max(2, Math.min(26, slot - GAP * 2))
  const every = Math.ceil(data.length / 7)

  if (max === 0) return <NativeText style={styles.none}>Nothing in these days yet.</NativeText>
  return (
    <View accessibilityLabel={title} style={styles.wrap}>
      <NativeText accessibilityLiveRegion="polite" style={styles.caption}>
        {picked ? `${picked.label}: ${format(picked.value)}` : `Highest: ${format(max)}. Tap a day for its number.`}
      </NativeText>
      <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={styles.plot}>
        {width > 0 && (
          <Svg height={HEIGHT + 1} width={width}>
            <Line stroke={colors.border} strokeWidth={1} x1={0} x2={width} y1={HEIGHT + 0.5} y2={HEIGHT + 0.5} />
            {data.map((bar, i) => {
              // A small number still shows as a bar that can be seen.
              const height = bar.value > 0 ? Math.max(3, (bar.value / max) * HEIGHT) : 0
              return height ? (
                <Rect
                  fill={bar.key === pickedKey ? colors.deep : colors.primary}
                  height={height}
                  key={bar.key}
                  rx={Math.min(4, barWidth / 2)}
                  width={barWidth}
                  x={i * slot + (slot - barWidth) / 2}
                  y={HEIGHT - height}
                />
              ) : null
            })}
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

/** A name, a number, and a thin bar that shows how it compares with the largest. */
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
      {sub ? <NativeText style={styles.shareSub}>{sub}</NativeText> : null}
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
  shareSub: { color: colors.textSecondary, fontSize: fs.label },
  track: { backgroundColor: colors.surfaceLight, borderRadius: 3, height: 6, overflow: 'hidden' },
  fillBar: { backgroundColor: colors.primary, borderRadius: 3, height: 6 },
})
