import { useCallback, useEffect, useRef, useState } from 'react'
import type { ComponentRef } from 'react'
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native'
import { withdrawalOverviewSchema } from '@shared/contracts/food/withdrawals'
import { Wallet } from 'lucide-react-native'
import { api } from '../../../api'
import { colors, fs } from '../../../theme'
import { useLoad } from '../../../useLoad'
import { setWalletSpot, useLandings } from '../../../walletSpot'
import { rupees } from '../model'

/** The wallet in the top bar of the restaurant's home: what is still to be paid to it. Opens Withdraw. */
export function WalletChip({ shopId, onPress }: { shopId: string; onPress: () => void }) {
  const path = `/food/partner/restaurants/${shopId}/withdrawals`
  const load = useCallback(() => api(path, withdrawalOverviewSchema), [path])
  const { data } = useLoad(load, 60_000, `food.wallet.${shopId}`)
  const amount = data ? rupees(data.duePaise) : 'Wallet'

  const icon = useRef<ComponentRef<typeof View>>(null)
  // It jumps once when the money of the splash has gone in.
  const landings = useLandings()
  const [before] = useState(landings)
  const [size] = useState(() => new Animated.Value(1))
  useEffect(() => {
    if (landings === before) return
    Animated.sequence([
      Animated.timing(size, { duration: 140, toValue: 1.22, useNativeDriver: true }),
      Animated.spring(size, { friction: 4, toValue: 1, useNativeDriver: true }),
    ]).start()
  }, [before, landings, size])

  return (
    <Animated.View style={{ transform: [{ scale: size }] }}>
      <Pressable
        accessibilityLabel={data ? `Wallet, ${amount} to be paid to you` : 'Wallet'}
        accessibilityRole="button"
        // The icon moves when the sum arrives and the chip grows.
        onLayout={() => icon.current?.measureInWindow((x, y, width, height) => setWalletSpot({ x: x + width / 2, y: y + height / 2 }))}
        onPress={onPress}
        style={styles.chip}
      >
        <View collapsable={false} ref={icon}>
          <Wallet color={colors.amber} size={16} />
        </View>
        <Text numberOfLines={1} style={styles.amount}>
          {amount}
        </Text>
      </Pressable>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  chip: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderColor: 'rgba(255,255,255,0.2)',
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    height: 32,
    paddingHorizontal: 10,
  },
  amount: { color: colors.white, fontSize: fs.secondary, fontWeight: '700' },
})
