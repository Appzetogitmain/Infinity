/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useState } from 'react'
import { Animated, Image, Pressable, View } from 'react-native'
import { spacing } from '@shared/tokens'
import { AddMoney } from './AddMoney'
import { RevealScreen, rise } from './RevealScreen'
import { Icon, Label, art, color, themed, tone } from './ui'

// TODO: the backend has no wallet yet (backend/src/core/payments), so everyone has an empty one.
// The list of transactions comes with it.
export function WalletScreen({
  from,
  onClose,
}: {
  from: { x: number; y: number }
  onClose: () => void
}) {
  const [adding, setAdding] = useState(false)

  return (
    <RevealScreen from={from} onClose={onClose} title="My Wallet">
      {(during) => (
        <View style={styles.content}>
          <Animated.View style={rise(during, 0.45)}>
            <View style={styles.card}>
              <Image source={art.login} style={styles.cover} />
              <View style={styles.cardText}>
                <Label style={styles.caption}>Available balance</Label>
                <Label style={styles.amount}>₹0.00</Label>
                <Pressable
                  accessibilityRole="button"
                  hitSlop={6}
                  onPress={() => setAdding(true)}
                  style={({ pressed }) => [styles.add, pressed && styles.pressed]}
                >
                  <Label style={styles.addText}>+ Add Money</Label>
                </Pressable>
              </View>
              <View style={styles.badge}>
                <Icon source={require('./images/wallet.png')} size={26} tint={color.white} />
              </View>
            </View>
          </Animated.View>

          <Animated.View style={rise(during, 0.58)}>
            <Label accessibilityRole="header" style={styles.title}>
              Transactions
            </Label>
            <View style={styles.empty}>
              <View style={styles.tile}>
                <Icon source={require('./images/history.png')} size={26} tint={color.brand} />
              </View>
              <Label style={styles.emptyTitle}>No transactions yet</Label>
              <Label style={styles.emptyText}>Your payments and refunds will show here</Label>
            </View>
          </Animated.View>
          {adding && <AddMoney onClose={() => setAdding(false)} />}
        </View>
      )}
    </RevealScreen>
  )
}

const styles = themed(() => ({
  content: { paddingHorizontal: spacing.md, paddingTop: 12 },
  cover: { height: 'auto', inset: 0, position: 'absolute', width: 'auto' },
  card: {
    alignItems: 'center',
    borderRadius: 20,
    boxShadow: `0px 6px 16px -2px ${tone('#04403A33')}`,
    flexDirection: 'row',
    height: 160,
    overflow: 'hidden',
    paddingHorizontal: 20,
  },
  cardText: { flex: 1 },
  caption: { color: tone('#D3F5EB'), fontSize: 13.5 },
  amount: { color: color.white, fontSize: 34, fontWeight: '800' },
  add: {
    alignSelf: 'flex-start',
    backgroundColor: color.white,
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    marginTop: 10,
    paddingHorizontal: 16,
  },
  addText: { color: color.brand, fontSize: 13.5, fontWeight: '700' },
  pressed: { opacity: 0.7 },
  badge: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF26',
    borderRadius: 26,
    height: 52,
    justifyContent: 'center',
    width: 52,
  },
  title: { color: '#00002B', fontSize: 16, fontWeight: '700', marginTop: 26 },
  empty: { alignItems: 'center', paddingTop: 56 },
  tile: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 32,
    borderWidth: 1,
    height: 64,
    justifyContent: 'center',
    marginBottom: 14,
    width: 64,
  },
  emptyTitle: { color: '#00002B', fontSize: 15, fontWeight: '700' },
  emptyText: { color: color.textMuted, fontSize: 13, marginTop: 3 },
}))
