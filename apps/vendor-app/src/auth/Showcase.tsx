import { useEffect } from 'react'
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, View, useAnimatedValue } from 'react-native'
import type { PartnerService } from '@shared/contracts/partners'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { pictures } from '../signup/pictures'

const GAP = 12
/** Not in the order of the sign-up: neighbours have different colours. */
const rows: readonly (readonly PartnerService[])[] = [
  ['restaurant', 'fitness', 'seller', 'beauty', 'repairs', 'pet-care'],
  ['healthcare', 'laundry', 'warehousing', 'home-services', 'b2b'],
]

/** Two rows with the pictures of every service, which pass by slowly in opposite directions. Decoration only. */
export function Showcase({ height }: { height: number }) {
  const { top } = useSafeAreaInsets()
  const tall = (height - top - GAP * 3) / 2
  return (
    <View
      accessibilityElementsHidden
      accessible={false}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.box, { height, paddingTop: top + GAP }]}
    >
      {rows.map((services, i) => (
        <PassingRow isBack={i === 1} key={i} services={services} tall={tall} />
      ))}
    </View>
  )
}

function PassingRow({ services, tall, isBack }: { services: readonly PartnerService[]; tall: number; isBack: boolean }) {
  const at = useAnimatedValue(0)
  const wide = tall * 1.3
  const length = services.length * (wide + GAP)

  useEffect(() => {
    let isGone = false
    const move = Animated.loop(
      Animated.timing(at, { duration: services.length * 7000, easing: Easing.linear, isInteraction: false, toValue: 1, useNativeDriver: true })
    )
    AccessibilityInfo.isReduceMotionEnabled().then(
      (isStill) => {
        if (!isStill && !isGone) move.start()
      },
      () => {}
    )
    return () => {
      isGone = true
      move.stop()
    }
  }, [at, services.length])

  const translateX = at.interpolate({ inputRange: [0, 1], outputRange: isBack ? [-length, 0] : [-wide / 2, -length - wide / 2] })
  // Three times, so the row never ends on a wide screen either.
  return (
    <Animated.View style={[styles.row, { transform: [{ translateX }] }]}>
      {[...services, ...services, ...services].map((service, i) => (
        <Image fadeDuration={0} key={i} resizeMode="cover" source={pictures[service].tile} style={[styles.picture, { height: tall, width: wide }]} />
      ))}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  box: { gap: GAP, overflow: 'hidden' },
  row: { flexDirection: 'row', gap: GAP },
  picture: { borderRadius: 20 },
})
