/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useState } from 'react'
import type { ReactNode } from 'react'
import {
  Alert,
  Animated,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native'
import type { TextInputProps } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { showPhone } from './auth'
import type { User } from './auth'
import { t } from './language'
import picker from './NativePicker'
import { Popup } from './Popup'
import { RevealScreen, rise } from './RevealScreen'
import { Button, Icon, Label, color, themed, tone } from './ui'

const genders = ['Male', 'Female', 'Other'] as const
const editable = ['name', 'photo', 'email', 'born', 'gender'] as const

/** The photo of the user, or the first letter of the name. */
export function Photo({ user, size }: { user: Pick<User, 'name' | 'photo'>; size: number }) {
  const round = { borderRadius: size / 2, height: size, width: size }
  return (
    <View style={[styles.photo, round]}>
      {user.photo ? (
        <Image source={{ uri: user.photo }} style={round} />
      ) : (
        <Label style={[styles.initial, { fontSize: size * 0.43 }]}>
          {[...user.name][0]?.toUpperCase()}
        </Label>
      )}
    </View>
  )
}

/** Page for the details of the user. The mobile number is the login, so it cannot change here. */
export function EditProfileScreen({
  user,
  from,
  onClose,
  onSave,
}: {
  user: User
  from: { x: number; y: number }
  onClose: () => void
  onSave: (user: User) => void
}) {
  const insets = useSafeAreaInsets()
  const [next, setNext] = useState(user)
  const [asking, setAsking] = useState<'gender' | 'photo'>()
  const { name, photo, email = '', born = '', gender } = next
  const change = (part: Partial<User>) => setNext((old) => ({ ...old, ...part }))

  const emailValid = email.trim() === '' || /^\S+@\S+\.\S+$/.test(email.trim())
  const changed = editable.some((key) => (next[key] ?? '') !== (user[key] ?? ''))

  const pickPhoto = async (camera: boolean) => {
    setAsking(undefined)
    try {
      const picked = await picker?.photo(camera)
      if (picked) change({ photo: picked })
    } catch {
      Alert.alert(t('Could not open the photo'), t('Please try another one.'))
    }
  }

  const pickDay = async () => {
    Keyboard.dismiss()
    const picked = await picker?.date(born || '2000-01-01')
    if (picked) change({ born: picked })
  }

  return (
    <>
      <RevealScreen bare from={from} onClose={onClose}>
        {(during, close) => (
          <Animated.View style={[styles.fill, { paddingTop: insets.top }, rise(during, 0.45)]}>
            <View style={styles.bar}>
              <Pressable
                accessibilityLabel={t('Back')}
                accessibilityRole="button"
                hitSlop={12}
                onPress={close}
                style={({ pressed }) => [styles.back, pressed && styles.pressed]}
              >
                <Icon source={require('./images/arrow.png')} size={24} tint={color.navy} />
              </Pressable>
              <Label accessibilityRole="header" style={styles.heading}>
                Your Profile
              </Label>
            </View>

            <KeyboardAvoidingView behavior="padding" style={styles.fill}>
              <ScrollView
                contentContainerStyle={styles.content}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                <View style={styles.dome}>
                  <View style={styles.domeFoot} />
                  <View style={[styles.domeSide, styles.domeLeft]} />
                  <View style={[styles.domeSide, styles.domeRight]} />
                  <View style={styles.domeTop} />
                </View>
                <View style={styles.card}>
                  <Pressable
                    accessibilityLabel={t('Change photo')}
                    accessibilityRole="button"
                    disabled={!picker}
                    onPress={() => setAsking('photo')}
                    style={({ pressed }) => [styles.avatar, pressed && styles.pressed]}
                  >
                    <Photo size={AVATAR} user={{ name: user.name, photo }} />
                    {picker && (
                      <View style={styles.badge}>
                        <Icon source={require('./images/edit.png')} size={17} tint={color.brand} />
                      </View>
                    )}
                  </Pressable>

                  <Input
                    autoCapitalize="words"
                    autoComplete="name"
                    label="Name"
                    maxLength={40}
                    onChangeText={(text) => change({ name: text })}
                    value={name}
                  />
                  <Frame label="Mobile" off raised>
                    <Label style={[styles.value, styles.valueOff]}>+91 {showPhone(user.phone)}</Label>
                  </Frame>
                  <Input
                    autoCapitalize="none"
                    autoComplete="email"
                    error={emailValid ? undefined : 'Please enter a complete email address'}
                    keyboardType="email-address"
                    label="Email"
                    maxLength={100}
                    onChangeText={(text) => change({ email: text })}
                    value={email}
                  />
                  {picker && (
                    <Choice
                      label="Date of birth"
                      onPress={() => void pickDay()}
                      value={born.split('-').reverse().join('/')}
                    />
                  )}
                  <Choice label="Gender" onPress={() => setAsking('gender')} value={gender ?? ''} />
                </View>
              </ScrollView>
              <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
                <Button
                  disabled={!changed || !emailValid || name.trim().length < 2}
                  icon={require('./images/check.png')}
                  label="Update profile"
                  onPress={() => {
                    Keyboard.dismiss()
                    onSave({ ...next, name: name.trim(), email: email.trim() || undefined })
                    close()
                  }}
                />
              </View>
            </KeyboardAvoidingView>
          </Animated.View>
        )}
      </RevealScreen>

      {asking === 'photo' && (
        <Popup
          onClose={() => setAsking(undefined)}
          subtitle="Take a new photo or choose one from your phone."
          title="Profile photo"
        >
          <View style={styles.options}>
            <Option
              icon={require('./images/camera.png')}
              label="Camera"
              onPress={() => void pickPhoto(true)}
            />
            <Option
              icon={require('./images/gallery.png')}
              label="Gallery"
              onPress={() => void pickPhoto(false)}
            />
            {photo && (
              <Option
                icon={require('./images/trash.png')}
                label="Remove photo"
                onPress={() => {
                  change({ photo: undefined })
                  setAsking(undefined)
                }}
                tint={color.red}
              />
            )}
          </View>
        </Popup>
      )}
      {asking === 'gender' && (
        <Popup onClose={() => setAsking(undefined)} subtitle="Choose one." title="Gender">
          <View style={styles.options}>
            {genders.map((each) => (
              <Option
                icon={each === gender ? require('./images/check.png') : undefined}
                key={each}
                label={each}
                onPress={() => {
                  change({ gender: each })
                  setAsking(undefined)
                }}
              />
            ))}
          </View>
        </Popup>
      )}
    </>
  )
}

/** Outline with its label on the edge, or inside while there is no value. */
function Frame({
  label,
  raised,
  active = false,
  off = false,
  error,
  children,
}: {
  label: string
  raised: boolean
  active?: boolean
  off?: boolean
  error?: string
  children?: ReactNode
}) {
  return (
    <View>
      <View
        style={[
          styles.frame,
          off && styles.frameOff,
          active && styles.frameActive,
          error !== undefined && styles.frameWrong,
        ]}
      >
        {children}
        <View style={[styles.label, raised && styles.labelRaised]}>
          <Label style={[styles.labelText, raised && styles.labelTextRaised]}>{label}</Label>
        </View>
      </View>
      {error && (
        <Label accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Label>
      )}
    </View>
  )
}

function Input({
  label,
  value,
  error,
  onChangeText,
  ...props
}: TextInputProps & {
  label: string
  value: string
  error?: string // shows once the field is left
  onChangeText: (text: string) => void
}) {
  const [active, setActive] = useState(false)
  return (
    <Frame
      active={active}
      error={active ? undefined : error}
      label={label}
      raised={active || value !== ''}
    >
      <TextInput
        accessibilityLabel={t(label)}
        cursorColor={color.brand}
        maxFontSizeMultiplier={1.2}
        onBlur={() => setActive(false)}
        onChangeText={onChangeText}
        onFocus={() => setActive(true)}
        returnKeyType="done"
        style={[styles.value, styles.input]}
        value={value}
        {...props}
      />
      {value !== '' && (
        <Pressable
          accessibilityLabel={t('Clear')}
          accessibilityRole="button"
          hitSlop={12}
          onPress={() => onChangeText('')}
          style={({ pressed }) => [styles.clear, pressed && styles.pressed]}
        >
          <Icon source={require('./images/plus.png')} size={13} tint={color.white} />
        </Pressable>
      )}
    </Frame>
  )
}

/** Looks like an input, but opens something to choose from. */
function Choice({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <Frame label={label} raised={value !== ''}>
        <Label style={styles.value}>{value}</Label>
        <Icon source={require('./images/chevron.png')} size={20} tint={color.textMuted} />
      </Frame>
    </Pressable>
  )
}

function Option({
  icon,
  label,
  tint = color.brand,
  onPress,
}: {
  icon?: number
  label: string
  tint?: string
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.option, pressed && styles.pressed]}
    >
      <Label style={styles.optionText}>{label}</Label>
      {icon !== undefined && <Icon source={icon} size={22} tint={tint} />}
    </Pressable>
  )
}

const AVATAR = 110
// The card rises around the photo: a round top (DOME) that bends into the straight edge with two
// circles of the page colour (BEND). HALF is where they touch the edge: √(DOME² + 2 · DOME · BEND).
const DOME = 71
const BEND = 54
const HALF = 113

const styles = themed(() => ({
  fill: { flex: 1 },
  pressed: { opacity: 0.7 },

  bar: { alignItems: 'center', flexDirection: 'row', gap: 10, height: 54, paddingHorizontal: 14 },
  back: { transform: [{ rotate: '180deg' }] },
  heading: { color: color.navy, flex: 1, fontSize: 19, fontWeight: '700' },
  content: { paddingBottom: 24, paddingHorizontal: 12, paddingTop: 14 },

  dome: {
    alignSelf: 'center',
    height: DOME,
    marginBottom: -1, // no gap between the two
    overflow: 'hidden',
    width: 2 * HALF,
  },
  domeFoot: {
    backgroundColor: color.white,
    bottom: 0,
    height: 31,
    left: 0,
    position: 'absolute',
    right: 0,
  },
  domeSide: {
    backgroundColor: color.page,
    borderRadius: BEND,
    bottom: 0,
    height: 2 * BEND,
    position: 'absolute',
    width: 2 * BEND,
  },
  domeLeft: { left: -BEND },
  domeRight: { right: -BEND },
  domeTop: {
    backgroundColor: color.white,
    borderRadius: DOME,
    height: 2 * DOME,
    left: HALF - DOME,
    position: 'absolute',
    top: 0,
    width: 2 * DOME,
  },
  card: {
    backgroundColor: color.white,
    borderRadius: 16,
    gap: 26,
    paddingBottom: 22,
    paddingHorizontal: 12,
  },

  avatar: { alignSelf: 'center', marginBottom: 12, marginTop: -AVATAR / 2 },
  photo: {
    alignItems: 'center',
    backgroundColor: tone('#C9F0E4'),
    justifyContent: 'center',
    overflow: 'hidden',
  },
  initial: { color: color.brand, fontWeight: '700' },
  badge: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderRadius: 16,
    bottom: 0,
    boxShadow: `0px 2px 6px ${tone('#04403A33')}`,
    height: 32,
    justifyContent: 'center',
    position: 'absolute',
    right: -4,
    width: 32,
  },

  frame: {
    alignItems: 'center',
    borderColor: color.line,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    height: 52,
    paddingHorizontal: 15,
  },
  frameActive: { borderColor: color.brand },
  frameOff: { backgroundColor: color.field },
  frameWrong: { borderColor: color.error },
  label: { left: 10, paddingHorizontal: 5, pointerEvents: 'none', position: 'absolute', top: 14 },
  labelRaised: { backgroundColor: color.white, borderRadius: 4, top: -10 },
  labelText: { color: color.textMuted, fontSize: 15.5, lineHeight: 21 },
  labelTextRaised: { fontSize: 12.5, lineHeight: 18 },
  value: { color: '#00002B', flex: 1, fontSize: 15.5, fontWeight: '600' },
  valueOff: { color: color.textMuted },
  input: { height: '100%', padding: 0 },
  clear: {
    alignItems: 'center',
    backgroundColor: tone('#8FA9A3'),
    borderRadius: 9,
    height: 18,
    justifyContent: 'center',
    transform: [{ rotate: '45deg' }],
    width: 18,
  },
  error: { color: color.error, fontSize: 12, marginLeft: 15, marginTop: 4 },

  footer: {
    backgroundColor: color.white,
    borderColor: tone('#E6F3EE'),
    borderTopWidth: 1,
    paddingHorizontal: 12,
    paddingTop: 12,
  },

  options: { marginTop: 10 },
  option: { alignItems: 'center', flexDirection: 'row', height: 52 },
  optionText: { color: '#00002B', flex: 1, fontSize: 16 },
}))
