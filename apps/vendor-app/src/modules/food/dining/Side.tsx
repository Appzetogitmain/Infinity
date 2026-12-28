import { useEffect, useState } from 'react'
import { Animated, Pressable, ScrollView, StyleSheet, Text as NativeText, View } from 'react-native'
import type { DiningChanges, DiningDto } from '@shared/contracts/food/dining'
import { BookOpen, Clock, Images, NotebookPen, Sparkles, X } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { colors, fs } from '../../../theme'
import { Box, Failed, Fill, Gradient, Loading, MenuRow, Row, Strong, Text, Toggle } from '../../../ui'
import { useBusy } from '../../../useLoad'
import { missing, summaries } from './model'
import type { Section } from './model'

export const sections: Record<Section, readonly [LucideIcon, string]> = {
  basics: [Clock, 'Timings and seats'],
  photos: [Images, 'Photos'],
  menu: [BookOpen, 'Menu card'],
  facilities: [Sparkles, 'Facilities'],
  about: [NotebookPen, 'About the place'],
}

/** Saves part of the dining details. True when the server took it; otherwise the reason is already on screen. */
export type SaveDining = (changes: DiningChanges) => Promise<boolean>

/** The sidebar of the Dining tab: the switch for table bookings, and everything customers see about eating here. */
export function Side({ name, dining, error, onRetry, onSave, onOpen, onClose }: {
  name: string
  dining: DiningDto | undefined
  error: string | undefined
  onRetry: () => void
  onSave: SaveDining
  onOpen: (section: Section) => void
  onClose: () => void
}) {
  const { top, bottom } = useSafeAreaInsets()
  const [isSaving, run] = useBusy()
  const [shift] = useState(() => new Animated.Value(-340))
  useEffect(() => {
    Animated.timing(shift, { duration: 220, toValue: 0, useNativeDriver: true }).start()
  }, [shift])
  const left = dining ? missing(dining) : []

  return (
    <View style={styles.wrap}>
      <Pressable accessibilityLabel="Close" accessibilityRole="button" onPress={onClose} style={styles.scrim} />
      <Animated.View accessibilityViewIsModal style={[styles.panel, { transform: [{ translateX: shift }] }]}>
        <View style={[styles.head, { paddingTop: top + 16 }]}>
          <Gradient />
          <Fill>
            <NativeText accessibilityRole="header" style={styles.title}>Dining details</NativeText>
            <NativeText numberOfLines={1} style={styles.name}>{name}</NativeText>
          </Fill>
          <Pressable accessibilityLabel="Close" accessibilityRole="button" hitSlop={8} onPress={onClose} style={styles.close}>
            <X color={colors.white} size={18} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={[styles.body, { paddingBottom: bottom + 24 }]} showsVerticalScrollIndicator={false}>
          {!dining ? (
            error ? <Failed error={error} onRetry={onRetry} /> : <Loading />
          ) : (
            <>
              <Box>
                <Row>
                  <Fill>
                    <Strong>Table bookings</Strong>
                    <Text size="caption" tone="muted">
                      {dining.isEnabled ? 'Customers can book a table' : left.length ? `First fill in: ${left.join(', ')}` : 'Off. Customers do not see you in Dining'}
                    </Text>
                  </Fill>
                  <Toggle disabled={isSaving || (!dining.isEnabled && left.length > 0)} label="Table bookings" onChange={(isEnabled) => void run(() => onSave({ isEnabled }))} value={dining.isEnabled} />
                </Row>
                {!dining.isAllowed && <Text size="caption" tone="danger">Infinity has paused dining for your restaurant. Please contact support.</Text>}
              </Box>
              <Box>
                {(Object.keys(sections) as Section[]).map((key) => (
                  <MenuRow icon={sections[key][0]} key={key} onPress={() => onOpen(key)} sub={shorten(summaries(dining)[key])} title={sections[key][1]} />
                ))}
              </Box>
              <Text size="caption" tone="muted">What you change here shows in the customer app at once. Your closed days come from the opening hours of the restaurant.</Text>
            </>
          )}
        </ScrollView>
      </Animated.View>
    </View>
  )
}

const shorten = (text: string) => (text.length > 70 ? `${text.slice(0, 67).trimEnd()}…` : text)

const styles = StyleSheet.create({
  wrap: { inset: 0, position: 'absolute', zIndex: 20 },
  scrim: { backgroundColor: 'rgba(11, 11, 36, 0.5)', inset: 0, position: 'absolute' },
  panel: { backgroundColor: colors.bg, borderBottomRightRadius: 24, borderTopRightRadius: 24, bottom: 0, left: 0, maxWidth: 340, overflow: 'hidden', position: 'absolute', top: 0, width: '86%' },
  head: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingBottom: 18, paddingHorizontal: 16 },
  title: { color: colors.white, fontSize: fs.title, fontWeight: '700' },
  name: { color: 'rgba(255,255,255,0.7)', fontSize: fs.secondary, marginTop: 2 },
  close: { alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 17, height: 34, justifyContent: 'center', width: 34 },
  body: { gap: 12, padding: 14 },
})
