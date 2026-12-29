/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useState } from 'react'
import { Animated, Pressable, ScrollView, View } from 'react-native'
import type { GestureResponderEvent } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { spacing } from '@shared/tokens'
import { AboutScreen } from './AboutScreen'
import type { User } from './auth'
import { t } from './language'
import { RevealScreen, rise } from './RevealScreen'
import { Appear, Empty, Icon, Label, Text, color, themed, tone } from './ui'
import { WalletScreen } from './WalletScreen'

type Page = 'about' | 'services' | 'wallet'

type Notice = {
  id: string
  kind: 'Bookings' | 'Offers' | 'Updates'
  icon: number
  title: string
  text: string
  page?: Page // opens when the notification is tapped
}

// TODO: the backend sends no notifications yet (backend/src/core/notifications). Until it does,
// everyone gets these. The real ones also need a time, and an order or booking to open.
const notices: Notice[] = [
  {
    id: 'welcome',
    kind: 'Updates',
    icon: require('./images/sparkle.png'),
    title: 'Welcome to Infinity',
    text: 'All your services in one app. Tap to see how it works.',
    page: 'about',
  },
  {
    id: 'services',
    kind: 'Updates',
    icon: require('./images/services.png'),
    title: 'More services are coming soon',
    text: 'Grocery, healthcare, repairs and more are on the way.',
    page: 'services',
  },
  {
    id: 'wallet',
    kind: 'Updates',
    icon: require('./images/wallet.png'),
    title: 'Meet your Infinity wallet',
    text: 'Your balance and payments will be in one place. Adding money opens soon.',
    page: 'wallet',
  },
  {
    id: 'otp',
    kind: 'Updates',
    icon: require('./images/shield.png'),
    title: 'Keep your OTP safe',
    text: 'Do not share it with anyone, even if they say they are from Infinity.',
  },
]

const filters = [
  {
    name: 'All',
    icon: require('./images/bell.png'),
    title: 'No notifications yet',
    text: 'Everything new will show here',
  },
  {
    name: 'Bookings',
    icon: require('./images/orders.png'),
    title: 'No booking updates yet',
    text: 'Updates about your bookings will show here',
  },
  {
    name: 'Offers',
    icon: require('./images/coupon.png'),
    title: 'No offers yet',
    text: 'Coupons and offers for you will show here',
  },
]

export const countUnread = ({ read = [] }: User) =>
  notices.filter(({ id }) => !read.includes(id)).length

export function NotificationsScreen({
  user,
  from,
  onClose,
  onSave,
  onServices,
}: {
  user: User
  from: { x: number; y: number }
  onClose: () => void
  onSave: (user: User) => void
  onServices: (event: GestureResponderEvent) => void
}) {
  const insets = useSafeAreaInsets()
  const [filter, setFilter] = useState(filters[0]!)
  // The page over this one, and the point it opens from.
  const [page, setPage] = useState<{ name: Page; from: { x: number; y: number } }>()

  const { read = [] } = user
  const unread = countUnread(user)
  const shown = notices.filter(({ kind }) => filter.name === 'All' || filter.name === kind)

  const open = ({ id, page: name }: Notice, event: GestureResponderEvent) => {
    if (!read.includes(id)) onSave({ ...user, read: [...read, id] })
    const { pageX = 0, pageY = 0 } = event.nativeEvent
    if (name === 'services') onServices(event)
    else if (name) setPage({ name, from: { x: pageX, y: pageY } })
  }

  return (
    <>
      <RevealScreen from={from} onClose={onClose} title="Notifications">
        {(during) => (
          <Animated.View style={[noticeStyles.fill, rise(during, 0.45)]}>
            <View style={noticeStyles.filters}>
              {filters.map((item) => {
                const selected = item === filter
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    hitSlop={5}
                    key={item.name}
                    onPress={() => setFilter(item)}
                    style={({ pressed }) => [
                      noticeStyles.chip,
                      selected && noticeStyles.chipSelected,
                      pressed && noticeStyles.pressed,
                    ]}
                  >
                    <Label style={[noticeStyles.chipText, selected && noticeStyles.chipTextSelected]}>
                      {item.name}
                    </Label>
                  </Pressable>
                )
              })}
            </View>

            <ScrollView
              contentContainerStyle={[noticeStyles.content, { paddingBottom: insets.bottom + 24 }]}
              showsVerticalScrollIndicator={false}
            >
              <Appear key={filter.name}>
                {shown.length === 0 ? (
                  <Empty icon={filter.icon} text={filter.text} title={filter.title} />
                ) : (
                  <>
                    <View style={noticeStyles.top}>
                      <Label accessibilityLiveRegion="polite" style={noticeStyles.count}>
                        {unread > 0 ? t('{count} new', { count: unread }) : 'You are all caught up'}
                      </Label>
                      {unread > 0 && (
                        <Pressable
                          accessibilityRole="button"
                          hitSlop={12}
                          onPress={() => onSave({ ...user, read: notices.map(({ id }) => id) })}
                          style={({ pressed }) => pressed && noticeStyles.pressed}
                        >
                          <Label style={noticeStyles.readAll}>Mark all as read</Label>
                        </Pressable>
                      )}
                    </View>
                    <View style={noticeStyles.list}>
                      {shown.map((notice) => (
                        <NoticeCard
                          canOpen={notice.page !== undefined}
                          icon={notice.icon}
                          isNew={!read.includes(notice.id)}
                          key={notice.id}
                          text={notice.text}
                          title={notice.title}
                          onPress={(event) => open(notice, event)}
                        />
                      ))}
                    </View>
                  </>
                )}
              </Appear>
            </ScrollView>
          </Animated.View>
        )}
      </RevealScreen>
      {page?.name === 'about' && (
        <AboutScreen from={page.from} onClose={() => setPage(undefined)} />
      )}
      {page?.name === 'wallet' && (
        <WalletScreen from={page.from} onClose={() => setPage(undefined)} />
      )}
    </>
  )
}

/** One notification. A module that lists its own uses it too. */
export function NoticeCard({
  icon,
  title,
  text,
  canOpen,
  isNew,
  onPress,
}: {
  icon: number
  title: string
  text: string
  canOpen: boolean
  isNew: boolean
  onPress: (event: GestureResponderEvent) => void
}) {
  return (
    <Pressable
      accessibilityLabel={`${isNew ? `${t('New')}. ` : ''}${t(title)}. ${t(text)}`}
      accessibilityRole="button"
      disabled={!isNew && !canOpen}
      onPress={onPress}
      style={({ pressed }) => [noticeStyles.card, pressed && noticeStyles.pressed]}
    >
      <View style={[noticeStyles.icon, !isNew && noticeStyles.iconRead]}>
        <Icon source={icon} size={21} tint={isNew ? color.brand : color.textMuted} />
      </View>
      <View style={noticeStyles.fill}>
        <View style={noticeStyles.titleRow}>
          <Label style={[noticeStyles.title, !isNew && noticeStyles.titleRead]}>{title}</Label>
          {isNew && <View style={noticeStyles.dot} />}
        </View>
        <Text style={noticeStyles.text}>{text}</Text>
      </View>
    </Pressable>
  )
}

export const noticeStyles = themed(() => ({
  fill: { flex: 1 },
  pressed: { opacity: 0.7 },

  filters: { flexDirection: 'row', gap: 8, paddingHorizontal: spacing.md, paddingVertical: 8 },
  chip: {
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 19,
    borderWidth: 1,
    height: 38,
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  chipSelected: { backgroundColor: color.brand, borderColor: color.brand },
  chipText: { color: color.textMuted, fontSize: 13.5, fontWeight: '700' },
  chipTextSelected: { color: color.white },

  content: { paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  top: { flexDirection: 'row', gap: 12, justifyContent: 'space-between', marginBottom: 10 },
  count: { color: '#00002B', flexShrink: 1, fontSize: 15, fontWeight: '700' },
  readAll: { color: color.brand, fontSize: 13.5, fontWeight: '700' },

  list: { gap: 10 },
  card: {
    backgroundColor: color.white,
    borderRadius: 18,
    boxShadow: `0px 4px 14px ${tone('#04403A14')}`,
    flexDirection: 'row',
    gap: 14,
    padding: 14,
  },
  icon: {
    alignItems: 'center',
    backgroundColor: tone('#D9F5EC'),
    borderRadius: 22,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  iconRead: { backgroundColor: tone('#EEF3F2') },
  titleRow: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  title: { color: '#00002B', flex: 1, fontSize: 15, fontWeight: '700' },
  titleRead: { color: color.textMuted, fontWeight: '600' },
  dot: { backgroundColor: '#FB204F', borderRadius: 4, height: 8, width: 8 }, // as on the bell
  text: { color: color.textMuted, fontSize: 13.5, lineHeight: 19, marginTop: 2 },
}))
