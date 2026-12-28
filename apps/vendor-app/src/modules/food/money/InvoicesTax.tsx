import { useCallback, useState } from 'react'
import { ScrollView, StyleSheet, Text as NativeText, View } from 'react-native'
import { TAX_SUMMARY_ORDERS, taxSummarySchema } from '@shared/contracts/food/withdrawals'
import type { TaxSummary } from '@shared/contracts/food/withdrawals'
import { ReceiptText } from 'lucide-react-native'
import { api } from '../../../api'
import { colors, fs } from '../../../theme'
import { Box, Card, Choices, Empty, Failed, Fill, Link, Loading, Page, Row, Strong, Text, useNow } from '../../../ui'
import { useLoad } from '../../../useLoad'
import { rupees } from '../model'
import { dayLabel, indianDay, useBack, weekdayOf, when } from '../more/shared'
import { monthLabel, monthsBack } from './shared'
import type { MoneyProps } from './shared'

/** How many months back the owner can look. */
const MONTHS = 12
/** Orders are shown this many at a time, so a busy month does not fill the page at once. */
const STEP = 50

type Money = Omit<TaxSummary['totals'], 'orders'>
const moneyHead = ['Food sales', 'GST', 'Packaging', 'Commission', 'Your share']
const moneyCells = (row: Money) => [
  rupees(row.foodPaise),
  rupees(row.gstPaise),
  rupees(row.packagingPaise),
  rupees(-row.commissionPaise),
  rupees(row.restaurantPaise),
]

/**
 * One month of the restaurant's delivered orders: what was sold, the tax and commission on it and the
 * restaurant's share, as sums, day by day and order by order. A summary to read, not a tax invoice.
 */
export function InvoicesTax({ shop, onBack }: MoneyProps) {
  useBack(onBack)
  // The books are kept in Indian time, so the newest month is the month in India.
  const thisMonth = indianDay(useNow(60_000)).slice(0, 7)
  const [chosen, setChosen] = useState<string>()
  const month = chosen ?? thisMonth
  const load = useCallback(
    () => api(`/food/partner/restaurants/${shop.id}/tax-summary?month=${month}`, taxSummarySchema),
    [shop.id, month]
  )
  const { data, error, reload } = useLoad(load)
  // While another month loads, the answer in hand is still for the month before.
  const shown = data?.month === month ? data : undefined

  return (
    <Page
      onBack={onBack}
      onRefresh={reload}
      tail={
        <Choices
          inBar
          label="Month"
          onPress={setChosen}
          options={monthsBack(thisMonth, MONTHS).map((id) => [id, monthLabel(id)] as const)}
          value={month}
        />
      }
      title="Invoices & tax"
    >
      <Box>
        <Row>
          <View style={styles.icon}>
            <ReceiptText color={colors.accent} size={20} />
          </View>
          <Fill>
            <Strong>{shop.name}</Strong>
            <Text size="caption" tone="muted">GSTIN: {shop.gstNumber || 'Not added'}</Text>
            <Text size="caption" tone="muted">FSSAI licence: {shop.fssaiNumber || 'Not added'}</Text>
          </Fill>
        </Row>
      </Box>
      {shown ? (
        <>
          {error ? <Text size="caption" tone="danger">{error}</Text> : null}
          <Month data={shown} key={shown.month} />
        </>
      ) : error ? (
        <Failed error={error} onRetry={() => void reload()} />
      ) : (
        <Loading />
      )}
    </Page>
  )
}

function Month({ data: { month, totals, days, orders } }: { data: TaxSummary }) {
  const [most, setMost] = useState(STEP)
  const name = monthLabel(month)
  return (
    <>
      <Card title={`Summary of ${name}`}>
        <Line label="Orders delivered" value={String(totals.orders)} />
        <Line label="Food sales" value={rupees(totals.foodPaise)} />
        <Line label="GST collected" value={rupees(totals.gstPaise)} />
        <Line label="Packaging" value={rupees(totals.packagingPaise)} />
        <Line label="Platform commission" value={rupees(-totals.commissionPaise)} />
        <Line bold label="Your share" value={rupees(totals.restaurantPaise)} />
        <Text size="caption" tone="muted">
          Food sales and packaging are without tax and before any discount. GST is the tax on the customers’ bills, on food and
          packaging together. Your share is worked out for each order when it is delivered.
        </Text>
      </Card>
      <View style={styles.notice}>
        <NativeText style={styles.noticeText}>
          This is a summary of your delivered orders. It is not a tax invoice. For your GST returns, use your own invoices or ask your accountant.
        </NativeText>
      </View>

      {totals.orders === 0 ? (
        <Empty icon={ReceiptText}>{`No delivered orders in ${name}.`}</Empty>
      ) : (
        <>
          <Card title="Day by day">
            <Table
              first="Day"
              head={['Orders', ...moneyHead]}
              rows={days.map((day) => ({
                cells: [String(day.orders), ...moneyCells(day)],
                key: day.day,
                name: `${weekdayOf(day.day)} ${dayLabel(day.day)}`,
              }))}
              total={[String(totals.orders), ...moneyCells(totals)]}
            />
          </Card>
          <Card title="Order by order">
            <Table
              first="Order"
              head={moneyHead}
              rows={orders.slice(0, most).map((order) => ({
                cells: moneyCells(order),
                key: order.id,
                name: order.number,
                under: when(order.deliveredAt),
              }))}
              wide
            />
            {orders.length > most && <Link label={`Show ${Math.min(STEP, orders.length - most)} more`} onPress={() => setMost(most + STEP)} />}
            {orders.length <= most && totals.orders > orders.length && (
              <Text size="caption" tone="muted">
                These are the newest {TAX_SUMMARY_ORDERS} orders of the month. The sums above count all {totals.orders}.
              </Text>
            )}
          </Card>
        </>
      )}
    </>
  )
}

const Line = ({ label, value, bold = false }: { label: string; value: string; bold?: boolean }) => (
  <View style={styles.line}>
    <NativeText style={[styles.lineLabel, bold && styles.lineBold]}>{label}</NativeText>
    <NativeText style={[styles.lineValue, bold && styles.lineBold]}>{value}</NativeText>
  </View>
)

type TableRow = { key: string; name: string; under?: string; cells: string[] }

/**
 * A table that is wider than the phone, so it scrolls sideways. The first column names the row.
 * A screen reader hears each row as one sentence, with the heading before each figure.
 */
function Table({ first, head, rows, total, wide = false }: { first: string; head: string[]; rows: TableRow[]; total?: string[]; wide?: boolean }) {
  const firstStyle = [styles.cell, wide ? styles.firstWide : styles.first]
  const spoken = (name: string, cells: string[]) => `${name}: ${cells.map((cell, index) => `${head[index] ?? ''} ${cell}`).join(', ')}`
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator>
      <View>
        <View style={[styles.tableRow, styles.tableHead]}>
          <NativeText style={[firstStyle, styles.headText]}>{first}</NativeText>
          {head.map((title) => (
            <NativeText key={title} style={[styles.cell, styles.number, styles.headText]}>{title}</NativeText>
          ))}
        </View>
        {rows.map((row) => (
          <View accessibilityLabel={spoken(row.under ? `${row.name}, ${row.under}` : row.name, row.cells)} accessible key={row.key} style={styles.tableRow}>
            <View style={firstStyle}>
              <NativeText numberOfLines={1} style={styles.rowName}>{row.name}</NativeText>
              {row.under ? <NativeText numberOfLines={1} style={styles.rowUnder}>{row.under}</NativeText> : null}
            </View>
            {row.cells.map((cell, index) => (
              <NativeText key={head[index]} style={[styles.cell, styles.number, styles.figure]}>{cell}</NativeText>
            ))}
          </View>
        ))}
        {total && (
          <View accessibilityLabel={spoken('Total', total)} accessible style={[styles.tableRow, styles.tableTotal]}>
            <NativeText style={[firstStyle, styles.totalText]}>Total</NativeText>
            {total.map((cell, index) => (
              <NativeText key={head[index]} style={[styles.cell, styles.number, styles.totalText]}>{cell}</NativeText>
            ))}
          </View>
        )}
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  icon: { alignItems: 'center', backgroundColor: colors.soft, borderRadius: 12, height: 42, justifyContent: 'center', width: 42 },
  line: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 26 },
  lineLabel: { color: colors.textSecondary, flex: 1, fontSize: fs.body },
  lineValue: { color: colors.text, fontSize: fs.body, fontWeight: '600' },
  lineBold: { color: colors.text, fontSize: fs.card, fontWeight: '700' },
  notice: { backgroundColor: colors.warningSoft, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 },
  noticeText: { color: colors.warning, fontSize: fs.secondary, fontWeight: '600' },
  tableRow: { alignItems: 'center', borderColor: colors.border, borderTopWidth: 1, flexDirection: 'row', minHeight: 40 },
  tableHead: { backgroundColor: colors.surfaceLight, borderRadius: 8, borderTopWidth: 0, minHeight: 34 },
  tableTotal: { borderColor: colors.line, borderTopWidth: 2 },
  // Every column has a fixed width, so the figures of all rows stand under their heading.
  cell: { paddingHorizontal: 8, paddingVertical: 6, width: 96 },
  first: { width: 92 },
  firstWide: { width: 156 },
  number: { textAlign: 'right' },
  headText: { color: colors.textSecondary, fontSize: fs.label, fontWeight: '700' },
  rowName: { color: colors.text, fontSize: fs.secondary, fontWeight: '600' },
  rowUnder: { color: colors.textSecondary, fontSize: fs.meta },
  figure: { color: colors.text, fontSize: fs.secondary },
  totalText: { color: colors.text, fontSize: fs.secondary, fontWeight: '700' },
})
