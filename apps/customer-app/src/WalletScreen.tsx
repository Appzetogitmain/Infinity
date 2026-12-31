/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useState } from 'react'
import type { ReactNode } from 'react'
import { Animated, Image, Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { spacing } from '@shared/tokens'
import { AddMoney } from './AddMoney'
import { rupees } from './kit/format'
import { fetchWallet } from './kit/pay'
import { useLoad } from './kit/useLoad'
import { RevealScreen, rise } from './RevealScreen'
import { Icon, Label, art, color, themed, tone } from './ui'

const kinds: Record<string, string> = {
  adjustment: 'Added by Infinity',
  cashback: 'Cashback',
  payment: 'Paid',
  referral: 'Referral reward',
  refund: 'Refund',
  topup: 'Money added',
}
/** What an entry was for. Modules have kinds of their own, such as "ride.online". */
const titleOf = (kind: string, amountPaise: number) => {
  if (kind === 'adjustment' && amountPaise < 0) return 'Taken by Infinity'
  const words = kind.replace(/[._-]/g, ' ')
  return kinds[kind] ?? words.charAt(0).toUpperCase() + words.slice(1)
}
const dayOf = (iso: string) => new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })

/** The one wallet, which pays in every module. */
export function WalletScreen({
  from,
  extra,
  onClose,
}: {
  from: { x: number; y: number }
  /** What a module adds under the balance. `reload` reads the wallet again. */
  extra?: (reload: () => unknown) => ReactNode
  onClose: () => void
}) {
  const insets = useSafeAreaInsets()
  const [adding, setAdding] = useState(false)
  const { data: wallet, error, reload } = useLoad(fetchWallet)

  return (
    <RevealScreen from={from} onClose={onClose} title="My Wallet">
      {(during) => (
        <>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Animated.View style={rise(during, 0.45)}>
            <View style={styles.card}>
              <Image source={art.login} style={styles.cover} />
              <View style={styles.cardText}>
                <Label style={styles.caption}>Available balance</Label>
                <Label style={styles.amount}>{wallet ? rupees(wallet.balancePaise) : '…'}</Label>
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
            {extra?.(reload)}
            <Label accessibilityRole="header" style={styles.title}>
              Transactions
            </Label>
            {wallet?.entries.length ? (
              wallet.entries.map((entry) => (
                <View key={entry.id} style={styles.entry}>
                  <View style={styles.cardText}>
                    <Label style={styles.emptyTitle}>{titleOf(entry.kind, entry.amountPaise)}</Label>
                    <Label style={styles.emptyText}>
                      {[dayOf(entry.createdAt), entry.note].filter(Boolean).join(' · ')}
                    </Label>
                  </View>
                  <Label style={[styles.sum, entry.amountPaise > 0 && styles.sumIn]}>
                    {entry.amountPaise > 0 ? '+' : '−'}
                    {rupees(Math.abs(entry.amountPaise))}
                  </Label>
                </View>
              ))
            ) : (
              <View style={styles.empty}>
                <View style={styles.tile}>
                  <Icon source={require('./images/history.png')} size={26} tint={color.brand} />
                </View>
                <Label style={styles.emptyTitle}>
                  {wallet ? 'No transactions yet' : (error ?? 'Loading…')}
                </Label>
                <Label style={styles.emptyText}>Your payments and refunds will show here</Label>
              </View>
            )}
          </Animated.View>
        </ScrollView>
        {adding && <AddMoney onAdded={reload} onClose={() => setAdding(false)} />}
        </>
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
  entry: {
    alignItems: 'center',
    borderBottomColor: color.line,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 12,
  },
  sum: { color: '#00002B', fontSize: 15, fontWeight: '700' },
  sumIn: { color: color.brand },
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
