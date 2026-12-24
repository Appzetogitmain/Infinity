import type { ReactNode } from 'react'
import { StyleSheet, Text as NativeText, View } from 'react-native'
import { colors, fs } from '../../../theme'

/** Small pieces the offers pages share. */

/** A name on the left and what it is on the right, such as "City" and "Indore". An empty value shows a dash. */
export const Line = ({ label, value }: { label: string; value: string }) => (
  <View style={styles.line}>
    <NativeText style={styles.lineLabel}>{label}</NativeText>
    <NativeText selectable style={styles.lineValue}>{value || '–'}</NativeText>
  </View>
)

/** Tags next to each other, on a new line when they do not fit. */
export const Tags = ({ children }: { children: ReactNode }) => <View style={styles.tags}>{children}</View>

const styles = StyleSheet.create({
  line: { alignItems: 'flex-start', flexDirection: 'row', gap: 12, justifyContent: 'space-between', paddingVertical: 3 },
  lineLabel: { color: colors.textSecondary, fontSize: fs.body },
  lineValue: { color: colors.text, flex: 1, fontSize: fs.body, fontWeight: '600', textAlign: 'right' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
})
