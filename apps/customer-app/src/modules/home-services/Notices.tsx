/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { Animated, Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useLoad } from '../../kit/useLoad'
import { t } from '../../language'
import { NoticeCard, noticeStyles as styles } from '../../NotificationsScreen'
import { RevealScreen, rise } from '../../RevealScreen'
import { Empty, Label } from '../../ui'
import { go } from './doormeets/web/navigate'
import { fetchNotices, markAllRead, markRead } from './unread'
import type { HomeNotice } from './unread'

const orders = require('../../images/orders.png') as number
const bell = require('../../images/bell.png') as number
const dayOf = (iso: string) => new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })

/** What happened with the bookings, in the look of Infinity's own notifications. */
export default function Notices({ from }: { from: { x: number; y: number } }) {
  const insets = useSafeAreaInsets()
  const { data: notices, error, reload } = useLoad(fetchNotices)
  const unread = notices?.filter(({ isRead }) => !isRead).length ?? 0
  // Marks are kept on this phone; when that fails the message only stays new.
  const change = (work: Promise<void>) => void work.then(reload, () => {})
  const open = ({ _id, isRead, bookingId }: HomeNotice) => {
    if (!isRead) change(markRead(_id))
    if (bookingId) go(`/user/booking/${bookingId}`)
  }
  return (
    <RevealScreen from={from} onClose={() => go(-1)} title="Service Notifications">
      {(during) => (
        <Animated.View style={[styles.fill, rise(during, 0.45)]}>
          <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]} showsVerticalScrollIndicator={false}>
            {!notices?.length ? (
              <Empty
                icon={bell}
                text={notices ? 'Updates about your bookings will show here' : (error ?? '')}
                title={notices ? 'No notifications yet' : error ? 'Could not load' : 'Loading…'}
              />
            ) : (
              <>
                <View style={styles.top}>
                  <Label accessibilityLiveRegion="polite" style={styles.count}>{unread > 0 ? t('{count} new', { count: unread }) : 'You are all caught up'}</Label>
                  {unread > 0 && (
                    <Pressable accessibilityRole="button" hitSlop={12} onPress={() => change(markAllRead())} style={({ pressed }) => pressed && styles.pressed}>
                      <Label style={styles.readAll}>Mark all as read</Label>
                    </Pressable>
                  )}
                </View>
                <View style={styles.list}>
                  {notices.map((notice) => (
                    <NoticeCard
                      canOpen={notice.bookingId !== null}
                      icon={notice.bookingId ? orders : bell}
                      isNew={!notice.isRead}
                      key={notice._id}
                      onPress={() => open(notice)}
                      text={`${notice.message}\n${dayOf(notice.createdAt)}`}
                      title={notice.title}
                    />
                  ))}
                </View>
              </>
            )}
          </ScrollView>
        </Animated.View>
      )}
    </RevealScreen>
  )
}
