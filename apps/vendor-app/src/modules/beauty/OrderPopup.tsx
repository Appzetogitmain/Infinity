import { Text as NativeText, View } from 'react-native'
import type { SaleDto } from '@shared/contracts/beauty'
import { House, Store } from 'lucide-react-native'
import { AlertPopup, popup as styles } from './AlertPopup'
import { Avatar } from './look'
import { rupees } from './model'
import { colors } from './skin'

const reasons = ['Out of stock', 'Product is damaged', 'Salon is closed', 'Cannot pack it today'] as const

/** A new product order. Accepting stops the ringing, and the order waits under Orders to be packed. Rejecting cancels it and pays the customer back. */
export function OrderPopup({ sale, more, withSalon, busy, onAccept, onReject, onView, onClose }: {
  sale: SaleDto
  /** How many others wait behind this one. */
  more: number
  withSalon: boolean
  busy: boolean
  onAccept: () => Promise<boolean>
  onReject: (reason: string) => Promise<boolean>
  onView: () => void
  onClose: () => void
}) {
  const { delivery } = sale
  const Place = delivery ? House : Store
  return (
    <AlertPopup
      acceptLabel="Slide to accept"
      busy={busy}
      onAccept={onAccept}
      onClose={onClose}
      onReject={onReject}
      onView={onView}
      reasons={reasons}
      rejectLabel="Reject order"
      sub={`#${sale.number}${withSalon ? `, ${sale.salon.name}` : ''}${more > 0 ? `, ${more} more waiting` : ''}`}
      summary={
        <View style={styles.row}>
          <Avatar name={sale.customer.name} size={50} />
          <View style={styles.grow}>
            <NativeText numberOfLines={1} style={styles.name}>{sale.customer.name || 'Customer'}</NativeText>
            <View style={styles.place}>
              <Place color={colors.gold} size={14} />
              <NativeText numberOfLines={2} style={[styles.small, styles.grow]}>{delivery ? `Home delivery, ${[delivery.address.line, delivery.address.city].filter(Boolean).join(', ')}` : 'Collects it at the salon'}</NativeText>
            </View>
          </View>
        </View>
      }
      title="New product order"
    >
      <View style={styles.items}>
        {sale.lines.map((line) => (
          <View key={line.name} style={styles.row}>
            <NativeText style={[styles.item, styles.grow]}>{line.quantity} × {line.name}</NativeText>
            <NativeText style={styles.item}>{rupees(line.quantity * line.pricePaise)}</NativeText>
          </View>
        ))}
        {delivery && delivery.feePaise > 0 && (
          <View style={styles.row}>
            <NativeText style={[styles.small, styles.grow]}>Delivery</NativeText>
            <NativeText style={styles.small}>{rupees(delivery.feePaise)}</NativeText>
          </View>
        )}
        <View style={[styles.row, styles.total]}>
          <View style={styles.grow}>
            <NativeText style={styles.item}>Total</NativeText>
            <NativeText style={styles.small}>{!sale.duePaise ? 'Paid online' : delivery ? `${rupees(sale.duePaise)} in cash at the door` : `${rupees(sale.duePaise)} to collect`}</NativeText>
          </View>
          <NativeText style={styles.amount}>{rupees(sale.totalPaise)}</NativeText>
        </View>
      </View>
    </AlertPopup>
  )
}
