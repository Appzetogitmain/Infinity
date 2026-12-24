import type { FunctionComponent } from 'react'
import { FileText, LifeBuoy, Wallet } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { Documents } from './Documents'
import { Earnings } from './Earnings'
import type { MoreProps } from './shared'
import { Support } from './Support'

export type { MoreProps } from './shared'

/**
 * The business pages of a restaurant, for the app's "More" list. Each one is a whole page with its own
 * title and back button: show `Component` in place of the list and give it the restaurant and a way back.
 */
export const moreScreens: { key: string; title: string; subtitle: string; icon: LucideIcon; Component: FunctionComponent<MoreProps> }[] = [
  { Component: Earnings, icon: Wallet, key: 'earnings', subtitle: 'What you earned, what was paid and what is due', title: 'Earnings' },
  { Component: Documents, icon: FileText, key: 'documents', subtitle: 'Your licences and papers, and what the admin said', title: 'Documents' },
  { Component: Support, icon: LifeBuoy, key: 'support', subtitle: 'Ask for help and read the replies', title: 'Help & support' },
]
