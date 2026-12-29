import { Share } from 'react-native'

type Receipt = {
  bookingNumber: string; createdAt: string; serviceCategory: string; paymentMethod: string; totalAmount: number; extraChargesTotal: number; minCartServiceCharge: number; instantMarkupCharged: number; promoDiscountAmount: number; finalAmount: number
  bookedItems: { quantity: number; card: { title: string; price: number } }[]
}
/** A receipt as text. It is not a tax invoice: Infinity has not decided how those are made. */
export function shareReceipt(b: Receipt) {
  const row = (name: string, rupees: number) => (rupees ? [`${name}: ₹${rupees}`] : [])
  const lines = [
    'Infinity receipt', `Booking ${b.bookingNumber}, ${new Date(b.createdAt).toDateString()}`, b.serviceCategory, '',
    ...b.bookedItems.map((i) => `${i.card.title} × ${i.quantity}: ₹${i.card.price}`),
    ...row('Visit fee', b.minCartServiceCharge), ...row('Instant booking', b.instantMarkupCharged), ...row('Coupon', -b.promoDiscountAmount), ...row('Added at the visit', b.extraChargesTotal),
    `Total: ₹${b.finalAmount}`, `Paid: ${b.paymentMethod === 'online' ? 'online' : 'at the visit'}`,
  ]
  return Share.share({ message: lines.join('\n') })
}
