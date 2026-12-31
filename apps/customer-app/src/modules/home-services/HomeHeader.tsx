/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { Pressable, View } from 'react-native'
import { t } from '../../language'
import { Icon, Label, color, themed, tone } from '../../ui'
import { currentPath, go, leaveModule } from './doormeets/web/navigate'
import { useUnread } from './unread'

const slop = { bottom: 8, left: 4, right: 4, top: 8 }

/** The round buttons of Infinity's home page, with the same pictures. */
function RoundButton({ icon, size, label, hasDot = false, onPress }: { icon: number; size: number; label: string; hasDot?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityLabel={label} accessibilityRole="button" hitSlop={slop} onPress={onPress} style={({ pressed }) => [styles.round, pressed && styles.pressed]}>
      <Icon source={icon} size={size} tint={color.navy} />
      {hasDot && <View style={styles.dot} />}
    </Pressable>
  )
}

export function BellButton() {
  const unread = useUnread()
  return (
    <RoundButton
      hasDot={unread > 0}
      icon={require('../../images/bell.png') as number}
      label={unread > 0 ? t('Notifications, {count} new', { count: unread }) : t('Notifications')}
      onPress={() => {
        if (currentPath() !== '/user/notifications') go('/user/notifications')
      }}
      size={17}
    />
  )
}

export function HomeHeader({ place, onPlace, onSearch }: { place: string; onPlace: () => void; onSearch: () => void }) {
  return (
    <View style={styles.header}>
      <Pressable accessibilityLabel={t('Back')} accessibilityRole="button" hitSlop={slop} onPress={leaveModule} style={({ pressed }) => [styles.round, styles.back, pressed && styles.pressed]}>
        <Icon source={require('../../images/chevron.png') as number} size={22} tint={color.navy} />
      </Pressable>
      <View style={styles.fill}>
        <Pressable accessibilityHint={t('Opens the page to choose another one')} accessibilityRole="button" hitSlop={slop} onPress={onPlace} style={({ pressed }) => [styles.place, pressed && styles.pressed]}>
          <Icon source={require('../../images/pin.png') as number} size={16} tint={color.brand} />
          <Label adjustsFontSizeToFit={false} style={styles.city}>{place}</Label>
          <Icon source={require('../../images/chevron.png') as number} size={15} tint={tone('#6FA79C')} />
        </Pressable>
        <Label accessibilityRole="header" style={styles.title}>What do you need today?</Label>
      </View>
      <RoundButton icon={require('../../images/search.png') as number} label={t('Search')} onPress={onSearch} size={17} />
      <BellButton />
    </View>
  )
}

const styles = themed(() => ({
  header: { alignItems: 'center', flexDirection: 'row', gap: 8, height: 62, paddingHorizontal: 12, width: '100%' },
  fill: { flex: 1 },
  pressed: { opacity: 0.7 },
  round: { alignItems: 'center', backgroundColor: tone('#D9F5EC'), borderRadius: 17, height: 34, justifyContent: 'center', width: 34 },
  back: { transform: [{ rotate: '90deg' }] },
  dot: { backgroundColor: '#FB204F', borderColor: tone('#E6FAF3'), borderRadius: 6, borderWidth: 2, height: 11, position: 'absolute', right: 1, top: 1, width: 11 },
  place: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 3, maxWidth: '100%' },
  city: { color: color.navy, flexShrink: 1, fontSize: 12.5, fontWeight: '400' },
  title: { color: '#00002B', fontSize: 14.5, fontWeight: '500', marginTop: 2 },
}))
