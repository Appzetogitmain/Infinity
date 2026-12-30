/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useState } from 'react'
import {
  Alert,
  Animated,
  Pressable,
  ScrollView,
  View,
} from 'react-native'
import type { GestureResponderEvent } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { spacing } from '@shared/tokens'
import { AboutScreen } from './AboutScreen'
import { showPhone } from './auth'
import type { User } from './auth'
import { EditProfileScreen, Photo } from './EditProfileScreen'
import { language, t } from './language'
import { languages } from './languages'
import { LanguageScreen } from './LanguageScreen'
import { privacy, terms } from './legal'
import { LegalScreen } from './LegalScreen'
import { LocationScreen } from './LocationScreen'
import { FoodOrdersPage } from './modules/food'
import { OffersScreen } from './OffersScreen'
import { Popup } from './Popup'
import { RevealScreen, Under, rise } from './RevealScreen'
import type { ModuleId } from './ServiceCard'
import { themes } from './theme'
import type { ThemeName } from './theme'
import { Button, Icon, Label, color, theme, themed, tone } from './ui'
import { WalletScreen } from './WalletScreen'
import { rupees } from './kit/format'
import { fetchWallet } from './kit/pay'
import { useLoad } from './kit/useLoad'

type Page = 'about' | 'edit' | 'language' | 'location' | 'notifications' | 'offers' | 'orders' | 'privacy' | 'terms' | 'wallet'

type Row = {
  icon: number
  label: string
  value?: string
  red?: boolean
  page?: Page
  onPress?: () => void
}

// TODO: rows without a page or onPress wait for theirs. The list follows the client's scope of work.
const soon = (label: string) => Alert.alert(t(label), t('Coming soon.'))

const activity: Row[] = [
  { icon: require('./images/orders.png'), label: 'Orders & bookings', page: 'orders' },
  { icon: require('./images/pin.png'), label: 'Saved addresses', page: 'location' },
]

const preferences: Row[] = [
  { icon: require('./images/bell.png'), label: 'Notifications', page: 'notifications' },
]

const more: Row[] = [
  { icon: require('./images/help.png'), label: 'Help & support' },
  { icon: require('./images/document.png'), label: 'Terms & Conditions', page: 'terms' },
  { icon: require('./images/shield.png'), label: 'Privacy Policy', page: 'privacy' },
  { icon: require('./images/info.png'), label: 'About Infinity', page: 'about' },
]

export function ProfileScreen({
  user,
  from,
  onClose,
  onLogout,
  onModule,
  onNotifications,
  onSave,
}: {
  user: User
  from: { x: number; y: number }
  onClose: () => void
  onLogout: () => void
  onModule: (id: ModuleId) => void
  onNotifications: (event: GestureResponderEvent) => void
  onSave: (user: User) => void
}) {
  const insets = useSafeAreaInsets()
  const [leaving, setLeaving] = useState(false)
  const [painting, setPainting] = useState(false)
  // The page over this one, and the point it opens from.
  const [page, setPage] = useState<{ name: Page; from: { x: number; y: number } }>()
  const [placing, setPlacing] = useState<{ x: number; y: number }>() // the location page over that of the orders opens from here

  const open = (name: Page, event: GestureResponderEvent) => {
    const { pageX = 0, pageY = 0 } = event.nativeEvent
    if (name === 'notifications') onNotifications(event)
    else setPage({ name, from: { x: pageX, y: pageY } })
  }
  const wallet = useLoad(fetchWallet)
  const closePage = () => {
    setPage(undefined)
    void wallet.reload() // money may have been added
  }

  return (
    <>
      <Under covered={page !== undefined}>
        <RevealScreen from={from} onClose={onClose} title="My Profile">
          {(during) => (
            <Animated.View style={[styles.fill, rise(during, 0.45)]}>
              <ScrollView
                contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
                showsVerticalScrollIndicator={false}
              >
                <View style={styles.person}>
                  <Photo size={74} user={user} />
                  <View style={styles.fill}>
                    <Label style={styles.name}>{user.name}</Label>
                    <Label style={styles.phone}>+91 {showPhone(user.phone)}</Label>
                    <Pressable
                      accessibilityRole="button"
                      hitSlop={10}
                      onPress={(event) => open('edit', event)}
                      style={({ pressed }) => [styles.edit, pressed && styles.pressed]}
                    >
                      <Label style={styles.editText}>Edit profile</Label>
                      <Chevron size={14} tint={color.brand} />
                    </Pressable>
                  </View>
                </View>
                <View style={styles.tiles}>
                  <Tile
                    icon={require('./images/wallet.png')}
                    label="My Wallet"
                    onPress={(event) => open('wallet', event)}
                    value={wallet.data ? rupees(wallet.data.balancePaise) : '…'}
                  />
                  <Tile
                    icon={require('./images/coupon.png')}
                    label="Coupons & offers"
                    onPress={(event) => open('offers', event)}
                  />
                </View>
                <Group onOpen={open} rows={activity} title="Your activity" />
                <Group
                  onOpen={open}
                  rows={[
                    {
                      icon: require('./images/theme.png'),
                      label: 'Theme',
                      onPress: () => setPainting(true),
                      value: theme,
                    },
                    {
                      icon: require('./images/language.png'),
                      label: 'Language',
                      page: 'language',
                      value: languages.find(([code]) => code === language)?.[1],
                    },
                    ...preferences,
                  ]}
                  title="Your preferences"
                />
                <Group
                  onOpen={open}
                  rows={[
                    ...more,
                    {
                      icon: require('./images/logout.png'),
                      label: 'Log out',
                      onPress: () => setLeaving(true),
                      red: true,
                    },
                  ]}
                  title="More"
                />
              </ScrollView>
            </Animated.View>
          )}
        </RevealScreen>
      </Under>
      {painting && (
        <Themes
          onClose={() => setPainting(false)}
          onPick={(next) => {
            onSave({ ...user, theme: next })
            setPainting(false)
          }}
        />
      )}
      {leaving && (
        <Popup
          onClose={() => setLeaving(false)}
          subtitle="You will need your mobile number and an OTP to log in again."
          title="Log out?"
        >
          <View style={styles.confirm}>
            <Button
              icon={require('./images/logout.png')}
              label="Yes, Log Out"
              onPress={() => {
                setLeaving(false)
                onLogout()
              }}
              tint={color.red}
            />
          </View>
        </Popup>
      )}
      {page?.name === 'edit' && (
        <EditProfileScreen from={page.from} onClose={closePage} onSave={onSave} user={user} />
      )}
      {page?.name === 'language' && (
        <LanguageScreen
          from={page.from}
          onClose={closePage}
          onPick={(code) => onSave({ ...user, language: code })}
        />
      )}
      {page?.name === 'location' && (
        <LocationScreen from={page.from} onClose={closePage} onSave={onSave} user={user} />
      )}
      {page?.name === 'offers' && (
        <OffersScreen from={page.from} onClose={closePage} onModule={onModule} />
      )}
      {page?.name === 'orders' && <FoodOrdersPage from={page.from} onClose={closePage} onLocation={setPlacing} user={user} />}
      {placing && <LocationScreen from={placing} onClose={() => setPlacing(undefined)} onSave={onSave} user={user} />}
      {page?.name === 'wallet' && <WalletScreen from={page.from} onClose={closePage} />}
      {page?.name === 'about' && <AboutScreen from={page.from} onClose={closePage} />}
      {page?.name === 'terms' && (
        <LegalScreen
          from={page.from}
          icon={require('./images/document.png')}
          onClose={closePage}
          page={terms}
        />
      )}
      {page?.name === 'privacy' && (
        <LegalScreen
          from={page.from}
          icon={require('./images/shield.png')}
          onClose={closePage}
          page={privacy}
        />
      )}
    </>
  )
}

function Chevron({ size, tint }: { size: number; tint: string }) {
  return (
    <View style={styles.right}>
      <Icon source={require('./images/chevron.png')} size={size} tint={tint} />
    </View>
  )
}

function Tile({
  icon,
  label,
  value,
  onPress,
}: {
  icon: number
  label: string
  value?: string
  onPress: (event: GestureResponderEvent) => void
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
    >
      <View style={styles.tileIcon}>
        <Icon source={icon} size={20} tint={color.brand} />
      </View>
      <View style={styles.fill}>
        <Label numberOfLines={2} style={styles.tileLabel}>{label}</Label>
        {value !== undefined && <Label style={styles.tileValue}>{value}</Label>}
      </View>
    </Pressable>
  )
}

function Group({
  title,
  rows,
  onOpen,
}: {
  title: string
  rows: Row[]
  onOpen: (page: Page, event: GestureResponderEvent) => void
}) {
  return (
    <View style={styles.group}>
      <View style={styles.groupTop}>
        <View style={styles.groupMark} />
        <Label accessibilityRole="header" style={styles.groupTitle}>
          {title}
        </Label>
      </View>
      {rows.map(({ icon, label, value, red, page, onPress = () => soon(label) }, i) => (
        <Pressable
          accessibilityRole="button"
          key={label}
          onPress={(event) => (page ? onOpen(page, event) : onPress())}
          style={({ pressed }) => [styles.row, i > 0 && styles.divided, pressed && styles.pressed]}
        >
          <Icon source={icon} size={21} tint={color.textMuted} />
          <Label style={[styles.rowLabel, red && styles.rowRed]}>{label}</Label>
          {value && <Label style={styles.rowValue}>{value}</Label>}
          <Chevron size={18} tint={tone('#8FA9A3')} />
        </Pressable>
      ))}
    </View>
  )
}

/** Popup with the colours to choose from. One tap paints the whole app. */
function Themes({
  onClose,
  onPick,
}: {
  onClose: () => void
  onPick: (theme: ThemeName) => void
}) {
  return (
    <Popup onClose={onClose} subtitle="Choose a colour for the whole app." title="Theme">
      <View accessibilityRole="radiogroup" style={styles.themes}>
        {(Object.keys(themes) as ThemeName[]).map((name) => {
          const selected = name === theme
          return (
            <Pressable
              accessibilityLabel={t(name)}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              key={name}
              onPress={() => onPick(name)}
              style={({ pressed }) => [styles.theme, pressed && styles.pressed]}
            >
              <View style={[styles.ring, selected && { borderColor: themes[name] }]}>
                <View style={[styles.swatch, { backgroundColor: themes[name] }]}>
                  {selected && (
                    <Icon source={require('./images/check.png')} size={22} tint={color.white} />
                  )}
                </View>
              </View>
              <Label style={[styles.themeName, selected && styles.themeSelected]}>{name}</Label>
            </Pressable>
          )
        })}
      </View>
    </Popup>
  )
}

const styles = themed(() => ({
  fill: { flex: 1 },
  pressed: { opacity: 0.7 },
  right: { transform: [{ rotate: '-90deg' }] },

  person: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderRadius: 22,
    flexDirection: 'row',
    gap: 16,
    padding: 16,
  },
  name: { color: '#00002B', fontSize: 21, fontWeight: '800' },
  phone: { color: color.textMuted, fontSize: 13.5, marginTop: 1 },
  edit: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', marginTop: 7 },
  editText: { color: color.brand, fontSize: 13.5, fontWeight: '700' },

  content: { gap: 14, paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  tiles: { flexDirection: 'row', gap: 12 },
  tile: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderRadius: 18,
    flex: 1,
    flexDirection: 'row',
    gap: 10,
    height: 72,
    paddingHorizontal: 12,
  },
  tileIcon: {
    alignItems: 'center',
    backgroundColor: color.field,
    borderRadius: 19,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
  tileLabel: { color: '#00002B', fontSize: 14, fontWeight: '600' },
  tileValue: { color: color.brand, fontSize: 13, fontWeight: '600', marginTop: 1 },

  group: { backgroundColor: color.white, borderRadius: 18, paddingBottom: 4, paddingTop: 14 },
  groupTop: { alignItems: 'center', flexDirection: 'row', gap: 12, marginBottom: 2 },
  groupMark: {
    backgroundColor: color.brand,
    borderBottomRightRadius: 3,
    borderTopRightRadius: 3,
    height: 24,
    width: 4,
  },
  groupTitle: { color: '#00002B', flex: 1, fontSize: 16, fontWeight: '700' },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 14,
    height: 52,
    marginHorizontal: 16,
  },
  divided: { borderColor: tone('#E6F3EE'), borderTopWidth: 1 },
  rowLabel: { color: '#00002B', flex: 1, fontSize: 15 },
  rowRed: { color: color.red },
  rowValue: { color: color.textMuted, fontSize: 13.5 },

  themes: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 14 },
  theme: { alignItems: 'center', gap: 3, paddingVertical: 7, width: '25%' },
  ring: { borderColor: color.white, borderRadius: 29, borderWidth: 2, padding: 4 },
  swatch: {
    alignItems: 'center',
    borderRadius: 23,
    height: 46,
    justifyContent: 'center',
    width: 46,
  },
  themeName: { color: color.textMuted, fontSize: 12 },
  themeSelected: { color: '#00002B', fontWeight: '700' },

  confirm: { marginTop: 18 },
}))
