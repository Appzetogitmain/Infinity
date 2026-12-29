import { useState } from 'react'
import { Pressable, Text as NativeText, View } from 'react-native'
import type { AppointmentDto, SaleDto } from '@shared/contracts/beauty'
import { GraduationCap, PackageOpen, ShoppingBag, Ticket } from 'lucide-react-native'
import { Button, Empty, Failed, Heading, Loading, Segment, Tag, Text } from '../../ui'
import type { useEverything } from './data'
import { dateOf, inPart, isSaleOpen, rupees, saleNames, saleTone, showDay } from './model'
import type { Part } from './model'
import { useToday } from './parts'
import { cardStyles as styles, tints, VisitCard } from './VisitCard'

const kinds = { course: [GraduationCap, 'Course'], plan: [Ticket, 'Package'], product: [ShoppingBag, 'Product'] } as const
/** More come with "Show more". */
const STEP = 20

/** Every booking and order of the salon in one list, also the finished and cancelled ones. */
export function Everything({ list, part, onPart, onVisit, onSale }: {
  list: ReturnType<typeof useEverything>
  part: Part
  onPart: (part: Part) => void
  onVisit: (visit: AppointmentDto) => void
  onSale: (sale: SaleDto) => void
}) {
  const [size, setSize] = useState(STEP)
  const { data, error, reload } = list
  const count = (one: Part) => data?.filter((work) => inPart(work, one)).length
  const shown = data?.filter((work) => inPart(work, part)) ?? []
  const parts: (readonly [Part, string, number?])[] = [['all', 'All', count('all')], ['visits', 'Bookings', count('visits')], ['products', 'Products', count('products')]]
  // Few salons sell packages or courses.
  if (count('others') || part === 'others') parts.push(['others', 'Others', count('others')])
  return (
    <>
      <Heading>All bookings and orders</Heading>
      <Segment onChange={(next) => { setSize(STEP); onPart(next) }} options={parts} value={part} />
      {!data ? error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading /> : !shown.length ? <Empty icon={PackageOpen}>Nothing here yet.</Empty> : <Text size="caption" tone="muted">The newest first</Text>}
      {shown.slice(0, size).map((work) =>
        work.visit ? <VisitCard key={work.visit.id} onOpen={() => onVisit(work.visit)} visit={work.visit} withDay /> : <SaleCard key={work.sale.id} onOpen={() => onSale(work.sale)} sale={work.sale} />
      )}
      {shown.length > size && <Button label="Show more" onPress={() => setSize(size + STEP)} tone="soft" />}
    </>
  )
}

/** One order, in the shape of a visit: the day it was made on the left, then who bought what. */
function SaleCard({ sale, onOpen }: { sale: SaleDto; onOpen: () => void }) {
  const today = useToday()
  const [Icon, kind] = kinds[sale.kind]
  const tone = saleTone(sale.status)
  const [back, ink] = tints[tone]
  const isDue = isSaleOpen(sale) && sale.duePaise > 0
  return (
    <View style={styles.card}>
      <Pressable accessibilityHint="Opens the order" accessibilityRole="button" onPress={onOpen} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <View style={[styles.when, { backgroundColor: back, gap: 6 }]}>
          <NativeText numberOfLines={2} style={[styles.day, { color: ink }]}>{showDay(dateOf(sale.createdAt), today)}</NativeText>
          <Icon color={ink} size={22} />
        </View>
        <View style={styles.fill}>
          <View style={styles.top}>
            <NativeText numberOfLines={1} style={styles.name}>{sale.customer.name || 'Customer'}</NativeText>
            <Tag label={saleNames[sale.status]} tone={tone} />
          </View>
          <NativeText numberOfLines={2} style={styles.what}>{sale.name}</NativeText>
          <View style={styles.meta}>
            <NativeText numberOfLines={1} style={[styles.small, styles.fill]}>{kind}{sale.delivery ? ', home delivery' : ''}, #{sale.number}</NativeText>
            <NativeText style={isDue ? styles.due : styles.small}>{isDue ? `${rupees(sale.duePaise)} due` : rupees(sale.totalPaise)}</NativeText>
          </View>
        </View>
      </Pressable>
    </View>
  )
}
