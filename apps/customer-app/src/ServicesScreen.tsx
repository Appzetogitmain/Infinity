import { Animated, ScrollView, StyleSheet } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { spacing } from '@shared/tokens'
import { RevealScreen, rise } from './RevealScreen'
import { ServiceCard } from './ServiceCard'
import { useShownServices } from './shownModules'
import type { ModuleId } from './ServiceCard'
import { tabBarHeight } from './TabBar'

/** Every other service is marked as coming soon. */
const ready: string[] = ['mobility', 'food']

/** Opens below the tab bar, which stays visible. */
export function ServicesScreen({
  from,
  openerOf,
  onClose,
}: {
  from: { x: number; y: number }
  openerOf: (id: ModuleId) => (() => void) | undefined
  onClose: () => void
}) {
  const insets = useSafeAreaInsets()
  const services = useShownServices()

  return (
    <RevealScreen from={from} modal={false} onClose={onClose} title="All Services">
      {(during) => (
        <Animated.View style={[styles.fill, rise(during, 0.45)]}>
          <ScrollView
            contentContainerStyle={[
              styles.grid,
              { paddingBottom: insets.bottom + tabBarHeight + 16 },
            ]}
            showsVerticalScrollIndicator={false}
          >
            {services.map((service) => (
              <ServiceCard
                key={service[0]}
                onPress={openerOf(service[0])}
                service={service}
                soon={!ready.includes(service[0])}
                style={styles.card}
              />
            ))}
          </ScrollView>
        </Animated.View>
      )}
    </RevealScreen>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grid: {
    columnGap: 9.5,
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: spacing.md,
    paddingTop: 12,
    rowGap: 12,
  },
  // Four plus gaps never fit, so there are always three in a row.
  card: { aspectRatio: 0.88, flexBasis: '25%', flexGrow: 1 },
})
