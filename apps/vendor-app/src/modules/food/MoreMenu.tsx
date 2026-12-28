import { useState } from 'react'
import { StyleSheet, Text as NativeText, View } from 'react-native'
import type { OwnedRestaurantDto } from '@shared/contracts/food'
import {
  BarChart3, Bell, BellRing, FileSpreadsheet, Gift, LayoutGrid, LogOut, MessageSquareReply, Package, ShieldAlert, Star, Store, Tag as TagIcon, Ticket,
} from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { colors, fs } from '../../theme'
import { Box, Button, Fill, Heading, Link, MenuRow, Page, Row, Sheet, Strong, Tag, Text, Toggle } from '../../ui'
import { hoursSummary } from './model'

/** A page of the list that the module's root shows. */
export type MoreTarget = 'info' | 'reviews' | 'insights' | 'offers'
/** A page that is plugged in from outside this file. `key` comes back in `onExtra`. */
export type MoreEntry = { key: string; title: string; subtitle: string; icon: LucideIcon }

/**
 * What the team's other partner app has and this app cannot do yet. Shown so an owner knows it is planned;
 * nothing behind these lines is made up. Take a line out when its page exists.
 * A line with a key at the end goes away by itself once a page with that key is plugged in.
 */
const soon: readonly (readonly [LucideIcon, string, string, string?])[] = [
  [Ticket, 'Your own offers and coupons', 'Discounts you set up and pay for yourself', 'coupons'],
  [Package, 'Combos', 'Several dishes together at one price'],
  [FileSpreadsheet, 'Upload the menu from a sheet', 'Add or change many dishes at once'],
  [MessageSquareReply, 'Reply to reviews', 'Answer what a customer wrote'],
  [ShieldAlert, 'Complaints and refunds', 'Wrong, missing or spilled dishes'],
  [Gift, 'Refer and earn', 'Invite another restaurant'],
  [Bell, 'Alerts when the app is closed', 'Today a new order shows only while the app is open'],
]

/** The More list: the pages of the restaurant, what is set on this phone, what is coming, and the login. */
export function MoreMenu({ shop, user, extra, vibrate, now, onBack, onVibrate, onGo, onExtra, onLogout, onServices }: {
  shop: OwnedRestaurantDto
  user: { phone: string; name: string }
  extra: readonly MoreEntry[]
  vibrate: boolean
  now: number
  onBack: () => void
  onVibrate: (vibrate: boolean) => void
  onGo: (to: MoreTarget) => void
  onExtra: (key: string) => void
  onLogout: () => void
  onServices: () => void
}) {
  const [isLeaving, setLeaving] = useState(false)
  const isPaused = shop.isAcceptingOrders && shop.pausedUntil !== null && Date.parse(shop.pausedUntil) > now
  const radius = shop.serviceRadiusKm === null ? '' : ` · delivers up to ${shop.serviceRadiusKm} km`
  // A plugged-in page with one of these keys does more than the page of the same name here, so it takes its place.
  const has = (key: string) => extra.some((entry) => entry.key === key)

  return (
    <Page
      flush
      onBack={onBack}
      overlay={
        isLeaving ? (
          <Sheet onClose={() => setLeaving(false)} title="Log out of this phone?">
            <Text tone="muted">New orders will not show on this phone until you log in again.</Text>
            <Button icon={LogOut} label="Log out" onPress={onLogout} tone="danger" />
            <Link label="Stay logged in" onPress={() => setLeaving(false)} />
          </Sheet>
        ) : undefined
      }
      title="More"
    >
      <Box onPress={() => onGo('info')}>
        <Row>
          <View style={styles.logo}>
            <NativeText style={styles.logoText}>{shop.name.slice(0, 1).toUpperCase()}</NativeText>
          </View>
          <Fill>
            <Strong>{shop.name}</Strong>
            <Text size="caption" tone="muted">{[shop.area, shop.city].filter(Boolean).join(', ')}</Text>
          </Fill>
          <Tag label={isPaused ? 'On a break' : shop.isOpen ? 'Online' : 'Offline'} tone={isPaused ? 'warning' : shop.isOpen ? 'success' : 'neutral'} />
        </Row>
      </Box>

      <Heading>Your restaurant</Heading>
      <Box>
        <MenuRow icon={Store} onPress={() => onGo('info')} sub={`${hoursSummary(shop.openingHours)}${radius}`} title="Restaurant info" />
        <MenuRow
          icon={Star}
          onPress={() => onGo('reviews')}
          sub={shop.ratingCount ? `★ ${shop.rating.toFixed(1)} from ${shop.ratingCount} ${shop.ratingCount === 1 ? 'review' : 'reviews'}` : 'What customers said about their orders'}
          title="Reviews"
        />
        <MenuRow icon={BarChart3} onPress={() => onGo('insights')} sub="Orders and sales by day, best-selling dishes" title="Insights" />
        {!has('coupons') && <MenuRow icon={TagIcon} onPress={() => onGo('offers')} sub="Coupons customers can use at your restaurant" title="Offers" />}
        {extra.map((entry) => (
          <MenuRow icon={entry.icon} key={entry.key} onPress={() => onExtra(entry.key)} sub={entry.subtitle} title={entry.title} />
        ))}
      </Box>

      <Heading>On this phone</Heading>
      <Box>
        <Row>
          <View style={styles.icon}>
            <BellRing color={colors.accent} size={18} />
          </View>
          <Fill>
            <NativeText style={styles.title}>Ring for a new order</NativeText>
            <NativeText style={styles.sub}>Sound and vibration until you answer, open or close its alert. A silent phone stays silent.</NativeText>
          </Fill>
          <Toggle label="Ring for a new order" onChange={onVibrate} value={vibrate} />
        </Row>
      </Box>

      <Heading>Coming soon</Heading>
      <Box>
        {soon.map(([icon, title, sub, key]) => (key && has(key) ? null : <MenuRow icon={icon} key={title} soon sub={sub} title={title} />))}
      </Box>

      <Heading>Your login</Heading>
      <Box>
        <Text tone="muted">{user.name ? `${user.name} · ` : ''}+91 {user.phone}</Text>
        <MenuRow icon={LayoutGrid} onPress={onServices} sub="Your other businesses, and adding one" title="My services" />
        <MenuRow danger icon={LogOut} onPress={() => setLeaving(true)} title="Log out" />
      </Box>
    </Page>
  )
}

const styles = StyleSheet.create({
  logo: { alignItems: 'center', backgroundColor: colors.primary, borderRadius: 14, height: 44, justifyContent: 'center', width: 44 },
  logoText: { color: colors.white, fontSize: fs.section, fontWeight: '700' },
  icon: { alignItems: 'center', backgroundColor: colors.surfaceLight, borderRadius: 12, height: 36, justifyContent: 'center', width: 36 },
  title: { color: colors.text, fontSize: fs.body, fontWeight: '600' },
  sub: { color: colors.textSecondary, fontSize: fs.label, marginTop: 2 },
})
