import { useCallback, useState } from 'react'
import { StyleSheet, Text as NativeText } from 'react-native'
import { foodContentSchemas } from '@shared/contracts/food'
import type { FoodContentKey } from '@shared/contracts/food'
import { FileText } from 'lucide-react-native'
import { api } from '../../../api'
import { colors, fs } from '../../../theme'
import { Box, Card, Empty, Failed, Heading, Loading, MenuRow, Page, Text } from '../../../ui'
import { useLoad } from '../../../useLoad'
import { useBack } from '../more/shared'
import type { MoreProps } from '../more/shared'
import { percentOf } from './model'
import { Line } from './parts'

/** The texts an admin writes that matter to a restaurant, in the order an owner reads them. */
const pages = [
  ['restaurant-partner-terms', 'Partner terms', 'The rules for selling on the platform'],
  ['commission-policy', 'Commission policy', 'What the platform keeps from each order'],
  ['packaging-policy', 'Packaging policy', 'How packaging is charged'],
  ['cancellation-policy', 'Cancellation policy', 'When an order can be cancelled'],
  ['refund-policy', 'Refund policy', 'How customers get their money back'],
  ['delivery-policy', 'Delivery policy', 'How orders reach the customer'],
  ['privacy-policy', 'Privacy policy', 'How your data and your customers’ data are kept'],
] as const satisfies readonly (readonly [FoodContentKey, string, string])[]
type Key = (typeof pages)[number][0]
type Written = { title: string; content: string }

const NOT_WRITTEN = 'Not written yet'

/** All the pages at once, so the list can say which are written and a page opens without waiting. */
const fetchPages = async () =>
  Object.fromEntries(
    await Promise.all(pages.map(async ([key]) => [key, await api(`/food/content/${key}`, foodContentSchemas[key])] as const))
  ) as Record<Key, Written>

/**
 * The platform's rules for a restaurant: first what an admin set for this restaurant, then the policies as a list.
 * A tap opens one to read. Nothing is written in the app: every text comes from the admin.
 */
export function Policies({ shop, onBack }: MoreProps) {
  const { data, error, reload } = useLoad(fetchPages, 0, 'food-policies')
  const [open, setOpen] = useState<Key>()
  const close = useCallback(() => setOpen(undefined), [])
  useBack(open ? close : onBack)

  const page = pages.find(([key]) => key === open)
  if (page && data) return <Reader name={page[1]} onBack={close} written={data[page[0]]} />

  return (
    <Page onBack={onBack} onRefresh={reload} title="Rules & policies">
      <Card title="Your terms">
        <Line label="Commission on food" value={percentOf(shop.commissionBps)} />
        <Line label="Menu prices include GST" value={shop.priceIncludesGst ? 'Yes' : 'No'} />
        <Line label="Delivers up to" value={shop.serviceRadiusKm === null ? 'The platform limit' : `${shop.serviceRadiusKm} km`} />
        <Text size="caption" tone="muted">Commission and GST are set by an admin for {shop.name}. Ask support to change them.</Text>
      </Card>
      <Heading>Policies</Heading>
      {!data ? (
        error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
      ) : (
        <>
          {error ? <Text size="caption" tone="danger">{error}</Text> : null}
          <Box>
            {pages.map(([key, name, about]) => (
              <MenuRow icon={FileText} key={key} onPress={() => setOpen(key)} sub={data[key].content ? about : NOT_WRITTEN} title={name} />
            ))}
          </Box>
        </>
      )}
    </Page>
  )
}

/** One policy to read. A blank line in the admin's text starts a new paragraph. */
function Reader({ name, written, onBack }: { name: string; written: Written; onBack: () => void }) {
  const paragraphs = written.content.split(/\n\s*\n/).map((text) => text.trim()).filter(Boolean)
  return (
    <Page onBack={onBack} title={name}>
      {paragraphs.length === 0 ? (
        <Empty icon={FileText}>{NOT_WRITTEN}</Empty>
      ) : (
        <Box>
          {written.title && written.title !== name ? <NativeText accessibilityRole="header" style={styles.title}>{written.title}</NativeText> : null}
          {paragraphs.map((text, index) => (
            <NativeText key={index} selectable style={styles.text}>{text}</NativeText>
          ))}
        </Box>
      )}
    </Page>
  )
}

const styles = StyleSheet.create({
  title: { color: colors.deep, fontSize: fs.section, fontWeight: '700' },
  text: { color: colors.text, fontSize: fs.card, lineHeight: 22 },
})
