import type { FunctionComponent } from 'react'
import { HandCoins, ReceiptText } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { InvoicesTax } from './InvoicesTax'
import type { MoneyProps } from './shared'
import { Withdraw } from './Withdraw'

export type { MoneyProps } from './shared'

/**
 * Two money pages of a restaurant, for the app's "More" list, in the same shape as `moreScreens`.
 * Each is a whole page with its own title and back button: show `Component` in place of the list
 * and give it the restaurant that is open and a way back.
 */
export const moneyScreens: { key: string; title: string; subtitle: string; icon: LucideIcon; Component: FunctionComponent<MoneyProps> }[] = [
  { Component: Withdraw, icon: HandCoins, key: 'withdraw', subtitle: 'Ask for a payout of what is due, and follow your requests', title: 'Withdraw' },
  { Component: InvoicesTax, icon: ReceiptText, key: 'invoices-tax', subtitle: 'Sales, GST and commission of a month, day by day', title: 'Invoices & tax' },
]
