import { useState } from 'react'
import { StyleSheet, Text as NativeText, View } from 'react-native'
import type { InsightDay, OwnedStoreDto } from '@shared/contracts/grocery/partner'
import { Info, Wallet } from 'lucide-react-native'
import { colors, fs } from '../../theme'
import { Box, Choices, Empty, Failed, Fill, Heading, Loading, Page, Row, Strong, Text } from '../../ui'
import { periods, plural, rupees, showDay } from './model'
import type { Period } from './model'
import { useInsights } from './useInsights'

/**
 * What the delivered orders of a period add up to: the products sold, the platform's commission, the store's part
 * and the cash the store took at the door. No balance is shown, because payouts are not recorded for stores.
 */
export function EarningsPage({ store, onBack }: { store: OwnedStoreDto; onBack: () => void }) {
  const [period, setPeriod] = useState<Period>('week')
  const { data, error, reload } = useInsights(store.id, period)
  // The newest day first, and only the days on which something was delivered.
  const days = data ? data.days.filter((day) => day.delivered > 0).reverse() : []

  return (
    <Page onBack={onBack} onRefresh={reload} tail={<Choices inBar label="Period" onPress={setPeriod} options={periods} value={period} />} title="Sales and earnings">
      <View style={styles.notice}>
        <Info color={colors.warning} size={18} />
        <Fill>
          <NativeText style={styles.noticeTitle}>Payouts are not recorded for stores yet.</NativeText>
          <NativeText style={styles.noticeText}>
            This page adds up your delivered orders. It is not a balance: you deliver your own orders and take the cash yourself.
          </NativeText>
        </Fill>
      </View>

      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data && error && <Text tone="danger">{error}</Text>}
      {data && (
        <>
          <Box>
            <Row>
              <Fill>
                <Strong>{period === 'today' ? 'Today' : `${showDay(data.from)} to ${showDay(data.to)}`}</Strong>
              </Fill>
              <Text size="caption" tone="muted">{plural(data.delivered, 'delivered order')}</Text>
            </Row>
            <Sums sums={data} />
            <Text size="caption" tone="muted">
              Your commission rate is {store.commissionBps / 100}% of the products now. Each order keeps the rate it was placed with.
            </Text>
          </Box>

          <Heading>Day by day</Heading>
          {days.length === 0 && <Empty icon={Wallet}>No order was delivered in these days.</Empty>}
          {days.map((day) => (
            <Box key={day.day}>
              <Row>
                <Fill>
                  <Strong>{showDay(day.day)}</Strong>
                </Fill>
                <Text size="caption" tone="muted">{plural(day.delivered, 'delivered order')}</Text>
              </Row>
              <Sums sums={day} />
            </Box>
          ))}
          <Text size="caption" tone="muted">
            An order counts on the day it was placed, once it is delivered. The cash is everything the customers paid at the door, with delivery, fees and tax.
          </Text>
        </>
      )}
    </Page>
  )
}

function Sums({ sums }: { sums: Pick<InsightDay, 'salesPaise' | 'commissionPaise' | 'sharePaise' | 'cashPaise'> }) {
  return (
    <>
      <Money label="Items total" paise={sums.salesPaise} />
      <Money label="Platform commission" paise={-sums.commissionPaise} />
      <Money label="Your share of the items" paise={sums.sharePaise} strong />
      <View style={styles.line} />
      <Money label="Cash you collected" paise={sums.cashPaise} />
    </>
  )
}

const Money = ({ label, paise, strong = false }: { label: string; paise: number; strong?: boolean }) => (
  <Row>
    <Fill>{strong ? <Strong>{label}</Strong> : <Text>{label}</Text>}</Fill>
    {strong ? <Strong>{rupees(paise)}</Strong> : <Text>{rupees(paise)}</Text>}
  </Row>
)

const styles = StyleSheet.create({
  notice: { alignItems: 'flex-start', backgroundColor: colors.warningSoft, borderRadius: 18, flexDirection: 'row', gap: 10, padding: 14 },
  noticeTitle: { color: colors.warning, fontSize: fs.card, fontWeight: '700' },
  noticeText: { color: colors.warning, fontSize: fs.secondary, marginTop: 2 },
  line: { backgroundColor: colors.surfaceLight, height: 1 },
})
