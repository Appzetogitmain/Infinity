import type { OwnedStoreDto } from '@shared/contracts/grocery/partner'
import { ChartColumn, Eye, LayoutGrid, LifeBuoy, ListPlus, LogOut, MessageSquare, Banknote, Star, Store, Wallet } from 'lucide-react-native'
import { Box, Heading, MenuRow, Text } from '../../ui'
import { plural } from './model'

export type MorePage = 'reviews' | 'insights' | 'earnings' | 'payouts' | 'feedback' | 'stores' | 'storefront' | 'bulk' | 'support'

/** The pages a seller opens now and then: how the store is doing, and help. */
export function More({ store, user, onOpen, onLogout, onServices }: {
  store: OwnedStoreDto
  user: { phone: string; name: string }
  onOpen: (page: MorePage) => void
  /** Asks first: the page that holds the tab shows the question. */
  onLogout: () => void
  onServices: () => void
}) {
  return (
    <>
      <Heading>Your business</Heading>
      <Box>
        <MenuRow icon={ChartColumn} onPress={() => onOpen('insights')} sub="Orders, sales and what sells best" title="Insights" />
        <MenuRow icon={Wallet} onPress={() => onOpen('earnings')} sub="Commission, your share and cash collected" title="Sales and earnings" />
        <MenuRow icon={Banknote} onPress={() => onOpen('payouts')} sub="What is due to you, and ask to be paid" title="Payouts" />
        <MenuRow
          icon={Star}
          onPress={() => onOpen('reviews')}
          sub={store.ratingCount ? `${store.rating.toFixed(1)} from ${plural(store.ratingCount, 'rating')}` : 'Not rated yet'}
          title="Ratings and reviews"
        />
      </Box>
      <Heading>Your stores and products</Heading>
      <Box>
        <MenuRow icon={Store} onPress={() => onOpen('stores')} sub="All your stores, and adding one more" title="My stores" />
        <MenuRow icon={Eye} onPress={() => onOpen('storefront')} sub="Your store as customers see it" title="Storefront" />
        <MenuRow icon={ListPlus} onPress={() => onOpen('bulk')} sub="Paste a list to add them all at once" title="Add many products" />
      </Box>
      <Heading>Help</Heading>
      <Box>
        <MenuRow icon={LifeBuoy} onPress={() => onOpen('support')} sub="Ask us and read our replies" title="Help and support" />
        <MenuRow icon={MessageSquare} onPress={() => onOpen('feedback')} sub="Tell us how the app is working for you" title="Send feedback" />
      </Box>
      <Heading>Your login</Heading>
      <Box>
        <Text tone="muted">{user.name ? `${user.name} · ` : ''}+91 {user.phone}</Text>
        <MenuRow icon={LayoutGrid} onPress={onServices} sub="Your other businesses, and adding one" title="My services" />
        <MenuRow danger icon={LogOut} onPress={onLogout} title="Log out" />
      </Box>
    </>
  )
}
