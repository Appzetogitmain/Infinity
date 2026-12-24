import { useState } from 'react'
import { StyleSheet, Text as NativeText, View } from 'react-native'
import type { OwnedStoreDto } from '@shared/contracts/grocery/partner'
import { INSIGHT_ORDERS } from '@shared/contracts/grocery/partner'
import { Ban, ClipboardList, IndianRupee, Receipt } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { colors, fs } from '../../theme'
import { Card, Choices, Failed, Fill, Loading, Page, Text } from '../../ui'
import { Bars, ShareBar } from './charts'
import { percentOf, periods, plural, rupees, showDay } from './model'
import type { Period } from './model'
import { useInsights } from './useInsights'

/** How the store did today, in 7 days or in 30: orders, sales, the days as bars, and what sells and what does not. */
export function InsightsPage({ store, onBack }: { store: OwnedStoreDto; onBack: () => void }) {
  const [period, setPeriod] = useState<Period>('week')
  const { data, error, reload } = useInsights(store.id, period)
  const placed = data ? data.orders + data.cancelled : 0
  const most = data?.topProducts[0]?.quantity ?? 0

  return (
    <Page onBack={onBack} onRefresh={reload} tail={<Choices dark label="Period" onPress={setPeriod} options={periods} value={period} />} title="Insights">
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data && error && <Text tone="danger">{error}</Text>}
      {data && (
        <>
          <View style={styles.grid}>
            <Figure icon={ClipboardList} label="Orders" sub={`${data.delivered} delivered`} value={String(data.orders)} />
            <Figure icon={IndianRupee} label="Sales" sub="Delivered orders" value={rupees(data.salesPaise)} />
            <Figure icon={Receipt} label="Average order" sub="For each delivered order" value={rupees(data.averageOrderPaise)} />
            <Figure
              bg={colors.dangerSoft}
              icon={Ban}
              label="Cancelled"
              sub={placed ? `${percentOf(data.cancelled, placed)}% of ${plural(placed, 'order')} placed` : 'No orders placed'}
              tint={colors.danger}
              value={String(data.cancelled)}
            />
          </View>
          {data.isPartial && <Text tone="danger">This store had more than {INSIGHT_ORDERS} orders in these days. Only the newest are counted.</Text>}

          {/* One day is one bar, which says nothing more than the number above. */}
          {data.days.length > 1 && (
            <>
              <Card title="Orders by day">
                <Bars
                  data={data.days.map((day) => ({ key: day.day, label: showDay(day.day), value: day.orders }))}
                  format={(value) => plural(value, 'order')}
                  title="Orders by day"
                />
              </Card>
              <Card title="Sales by day">
                <Bars
                  data={data.days.map((day) => ({ key: day.day, label: showDay(day.day), value: day.salesPaise }))}
                  format={rupees}
                  title="Sales by day"
                />
              </Card>
            </>
          )}

          <Card title="Best-selling products">
            {data.topProducts.length === 0 && <Text tone="muted">Nothing was delivered in these days.</Text>}
            {data.topProducts.map((product, i) => (
              <ShareBar
                key={product.productId}
                name={`${i + 1}. ${product.name}`}
                percent={percentOf(product.quantity, most)}
                sub={`${product.quantity} sold`}
                value={rupees(product.salesPaise)}
              />
            ))}
          </Card>

          <Card title="Products that sold nothing">
            {data.unsoldCount === 0 ? (
              <Text tone="muted">{store.productCount ? 'Every product on sale was sold in these days.' : 'You have no products yet. Add them under Products.'}</Text>
            ) : (
              <>
                <Text size="caption" tone="muted">{plural(data.unsoldCount, 'product')} on sale now {data.unsoldCount === 1 ? 'was' : 'were'} in no delivered order of these days.</Text>
                {data.unsold.map((product) => (
                  <NativeText key={product.id} numberOfLines={1} style={styles.unsold}>{product.name}</NativeText>
                ))}
                {data.unsoldCount > data.unsold.length && <Text size="caption" tone="muted">and {data.unsoldCount - data.unsold.length} more</Text>}
              </>
            )}
          </Card>
          <Text size="caption" tone="muted">
            Orders are counted on the day they were placed, without the cancelled ones. Sales are the products of delivered orders, without delivery, fees and tax.
          </Text>
        </>
      )}
    </Page>
  )
}

function Figure({ icon: Icon, value, label, sub, tint = colors.primary, bg = colors.soft }: { icon: LucideIcon; value: string; label: string; sub: string; tint?: string; bg?: string }) {
  return (
    <View style={styles.figure}>
      <View style={[styles.round, { backgroundColor: bg }]}>
        <Icon color={tint} size={16} />
      </View>
      <Fill>
        <NativeText style={styles.label}>{label}</NativeText>
        <NativeText numberOfLines={1} style={styles.value}>{value}</NativeText>
        <NativeText numberOfLines={2} style={styles.sub}>{sub}</NativeText>
      </Fill>
    </View>
  )
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  figure: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 18, borderWidth: 1, flexBasis: '47%', flexDirection: 'row', flexGrow: 1, gap: 10, padding: 12 },
  round: { alignItems: 'center', borderRadius: 17, height: 34, justifyContent: 'center', width: 34 },
  label: { color: colors.textSecondary, fontSize: fs.label, fontWeight: '600' },
  value: { color: colors.text, fontSize: fs.amount, fontWeight: '700' },
  sub: { color: colors.textSecondary, fontSize: fs.meta },
  unsold: { borderTopColor: colors.surfaceLight, borderTopWidth: 1, color: colors.text, fontSize: fs.body, paddingTop: 8 },
})
