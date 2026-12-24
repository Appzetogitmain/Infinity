/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Animated,
  BackHandler,
  Easing,
  Image,
  Keyboard,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  useAnimatedValue,
  useWindowDimensions,
} from 'react-native'
import type { GestureResponderEvent, TextInputInstance } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { LoginHero } from './LoginHero'
import { TEST_CODE, checkOtp, saveName, sendOtp, showPhone, toPhone } from './auth'
import type { User } from './auth'
import { Appear, Button, Icon, Label, Reveal, color } from './ui'

const PHONE = 0
const OTP = 1
const NAME = 2
const OTP_LENGTH = 6
const RESEND_SECONDS = 30

/** Mobile number, then OTP, then the name of a first-time user. */
export function LoginScreen({
  onLogin,
  onGone,
}: {
  onLogin: (user: User) => void
  onGone: () => void
}) {
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const [step, setStep] = useState(PHONE)
  const [phone, setPhone] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [code, setCode] = useState('')
  const [user, setUser] = useState<User>() // once the code is accepted
  const verified = user !== undefined
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [wait, setWait] = useState(0)
  const [welcome, setWelcome] = useState({ x: 0, y: 0, name: '', shown: false })
  const phoneInput = useRef<TextInputInstance>(null)
  const codeInput = useRef<TextInputInstance>(null)
  const nameInput = useRef<TextInputInstance>(null)
  const checking = useRef(false) // a digit typed during a check must not use up another try

  const hero = useAnimatedValue(0) // logo and services come in
  const sheet = useAnimatedValue(0) // form rises, its parts follow one after another
  const slide = useAnimatedValue(PHONE) // step in view
  const lift = useAnimatedValue(0) // keyboard height
  const shake = useAnimatedValue(0)
  const reveal = useAnimatedValue(0) // purple circle covers the screen
  const fade = useAnimatedValue(1) // screen gives way to the home page

  useEffect(() => {
    Animated.stagger(220, [
      Animated.spring(hero, { friction: 7, tension: 34, toValue: 1, useNativeDriver: true }),
      Animated.spring(sheet, { friction: 9, tension: 38, toValue: 1, useNativeDriver: true }),
    ]).start()
  }, [hero, sheet])

  useEffect(() => {
    const move = (toValue: number) =>
      Animated.spring(lift, { bounciness: 3, speed: 16, toValue, useNativeDriver: true }).start()
    const shown = Keyboard.addListener('keyboardDidShow', (e) => move(e.endCoordinates.height))
    const hidden = Keyboard.addListener('keyboardDidHide', () => move(0))
    return () => {
      shown.remove()
      hidden.remove()
    }
  }, [lift])

  useEffect(() => {
    if (step !== OTP || wait === 0) return
    const timer = setTimeout(() => setWait(wait - 1), 1000)
    return () => clearTimeout(timer)
  }, [step, wait])

  const goTo = (next: number) => {
    setStep(next)
    setError('')
    Animated.spring(slide, {
      friction: 10,
      tension: 55,
      toValue: next,
      useNativeDriver: true,
    }).start()
    ;[phoneInput, codeInput, nameInput][next]?.current?.focus()
  }

  // The back button returns to the number instead of closing the app.
  useEffect(() => {
    if (step !== OTP) return
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      goTo(PHONE)
      return true
    })
    return () => back.remove()
  })

  const fail = (message: string) => {
    setError(message)
    shake.setValue(0)
    Animated.timing(shake, {
      duration: 440,
      easing: Easing.linear,
      toValue: 1,
      useNativeDriver: true,
    }).start()
  }

  const requestCode = async () => {
    setBusy(true)
    try {
      await sendOtp(phone)
      setCode('')
      setWait(RESEND_SECONDS)
      goTo(OTP)
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Could not send the OTP. Please try again.')
    }
    setBusy(false)
  }

  const enterCode = async (text: string) => {
    if (checking.current || verified) return
    const next = text.replace(/\D/g, '').slice(0, OTP_LENGTH)
    setCode(next)
    setError('')
    if (next.length < OTP_LENGTH) return
    checking.current = true
    setBusy(true)
    try {
      const found = await checkOtp(phone, next)
      setUser(found)
      // Time to see the boxes turn green. Someone who has a name already is not asked again.
      setTimeout(() => (found.name ? enter(found) : goTo(NAME)), 750)
    } catch (e) {
      setCode('')
      fail(e instanceof Error ? e.message : 'Wrong OTP. Please try again.')
    }
    checking.current = false
    setBusy(false)
  }

  const finish = (event?: GestureResponderEvent) => {
    if (!nameValid || !user || welcome.shown) return
    const named = { ...user, name: name.trim() }
    void saveName(named.name).catch(() => {}) // if it fails, the next login asks again
    enter(named, event)
  }

  const enter = (known: User, event?: GestureResponderEvent) => {
    Keyboard.dismiss()
    const { pageX = width / 2, pageY = height * 0.6 } = event?.nativeEvent ?? {}
    setWelcome({ x: pageX, y: pageY, name: known.name.split(/\s+/)[0] ?? '', shown: true })
    Animated.timing(reveal, {
      duration: 620,
      easing: Easing.inOut(Easing.cubic),
      toValue: 1,
      useNativeDriver: true,
    }).start(() => {
      onLogin(known)
      Animated.timing(fade, {
        delay: 1300,
        duration: 420,
        toValue: 0,
        useNativeDriver: true,
      }).start(onGone)
    })
  }

  const phoneValid = /^[6-9]\d{9}$/.test(phone)
  const nameValid = name.trim().length >= 2
  const firstName = name.trim().split(/\s+/)[0]

  /** The parts of the form rise one after another behind the sheet. */
  const rise = (order: number) => ({
    opacity: sheet.interpolate({
      extrapolate: 'clamp',
      inputRange: [0.35 + order * 0.13, 0.62 + order * 0.13],
      outputRange: [0, 1],
    }),
    transform: [
      {
        translateY: sheet.interpolate({
          extrapolate: 'clamp',
          inputRange: [0.35 + order * 0.13, 0.62 + order * 0.13],
          outputRange: [28, 0],
        }),
      },
    ],
  })

  // The scene shrinks into the space that the form and the keyboard leave.
  const room = height - insets.top - insets.bottom - FORM
  const fit = (space: number, needed: number) => Math.min(1, Math.max(0, space / needed))

  return (
    <Animated.View needsOffscreenAlphaCompositing style={[styles.screen, { opacity: fade }]}>
      <StatusBar barStyle="light-content" />
      <Image source={require('./images/login.jpg')} style={styles.background} />
      <Animated.View
        style={[
          styles.hero,
          {
            paddingTop: insets.top,
            transform: [
              {
                translateY: lift.interpolate({
                  inputRange: [0, 200, 400],
                  outputRange: [0, -70, -177],
                }),
              },
              {
                scale: lift.interpolate({
                  extrapolate: 'clamp',
                  inputRange: [0, 200, 400],
                  outputRange: [fit(room, 400), fit(room - 200, 320), fit(room - 400, 320)],
                }),
              },
            ],
          },
        ]}
      >
        <LoginHero leave={reveal} lift={lift} open={hero} />
      </Animated.View>

      <Animated.View
        style={[
          styles.sheet,
          {
            paddingBottom: SHEET_SPARE + insets.bottom + 18,
            transform: [
              {
                translateY: Animated.subtract(
                  sheet.interpolate({ inputRange: [0, 1], outputRange: [460, 0] }),
                  lift
                ),
              },
            ],
          },
        ]}
      >
        <Animated.View style={[styles.progress, rise(0)]}>
          {[PHONE, OTP, NAME].map((i) => (
            <View key={i} style={styles.progressBar}>
              <Animated.View
                style={[
                  styles.progressFill,
                  {
                    transform: [
                      {
                        translateX: slide.interpolate({
                          extrapolate: 'clamp',
                          inputRange: [i - 1, i],
                          outputRange: [-36, 0],
                        }),
                      },
                    ],
                  },
                ]}
              />
            </View>
          ))}
        </Animated.View>

        <Animated.View
          style={{
            transform: [
              {
                translateX: shake.interpolate({
                  inputRange: [0, 0.15, 0.35, 0.55, 0.75, 0.9, 1],
                  outputRange: [0, -11, 11, -8, 8, -4, 0],
                }),
              },
            ],
          }}
        >
          <Step active={step === PHONE} at={slide} index={PHONE}>
            <Animated.View style={rise(0)}>
              <Label style={styles.title}>Login or Sign up</Label>
              <Label style={styles.subtitle}>Enter your mobile number to get started</Label>
            </Animated.View>
            <Animated.View style={rise(1)}>
              <Field error={step === PHONE && error !== ''} valid={phoneValid}>
                {(focus) => (
                  <>
                    <Label style={styles.country}>🇮🇳 +91</Label>
                    <View style={styles.divider} />
                    <TextInput
                      accessibilityLabel="Mobile number"
                      autoComplete="tel-national"
                      cursorColor={color.purple}
                      keyboardType="number-pad"
                      maxFontSizeMultiplier={1.2}
                      onChangeText={(text) => {
                        setPhone(toPhone(text))
                        setError('')
                      }}
                      placeholder="98765 43210"
                      placeholderTextColor="#A9A4C9"
                      ref={phoneInput}
                      style={[styles.input, styles.phone]}
                      value={showPhone(phone)}
                      {...focus}
                    />
                  </>
                )}
              </Field>
            </Animated.View>
            <Animated.View style={rise(2)}>
              <Terms agreed={agreed} hint={phoneValid} onChange={setAgreed} />
            </Animated.View>
          </Step>

          <Step active={step === OTP} at={slide} index={OTP}>
            <Label style={styles.title}>Verify your number</Label>
            <View style={styles.row}>
              <Label style={styles.subtitle}>OTP for +91 {showPhone(phone)}</Label>
              <Pressable
                accessibilityRole="button"
                disabled={verified}
                hitSlop={12}
                onPress={() => goTo(PHONE)}
              >
                <Label style={styles.link}>Change</Label>
              </Pressable>
            </View>
            <View style={styles.boxes}>
              {Array.from({ length: OTP_LENGTH }, (_, i) => (
                <CodeBox
                  active={step === OTP && i === code.length}
                  digit={code[i] ?? ''}
                  error={error !== ''}
                  key={i}
                  order={i}
                  verified={verified}
                />
              ))}
              <TextInput
                accessibilityLabel="OTP"
                autoComplete="sms-otp"
                caretHidden
                keyboardType="number-pad"
                onChangeText={enterCode}
                ref={codeInput}
                style={styles.hiddenInput}
                textContentType="oneTimeCode"
                value={code}
              />
            </View>
            <View style={[styles.row, styles.extra]}>
              {wait > 0 ? (
                <Label style={styles.hint}>Resend OTP in 0:{String(wait).padStart(2, '0')}</Label>
              ) : (
                <Pressable accessibilityRole="button" hitSlop={12} onPress={requestCode}>
                  <Label style={styles.link}>Resend OTP</Label>
                </Pressable>
              )}
              {__DEV__ && <Label style={styles.test}>Test build: use {TEST_CODE}</Label>}
            </View>
          </Step>

          <Step active={step === NAME} at={slide} index={NAME}>
            <Label style={styles.title}>What’s your name?</Label>
            <Label style={styles.subtitle}>You are new here. Tell us what to call you</Label>
            <Field error={false} valid={nameValid}>
              {(focus) => (
                <>
                  <Icon source={require('./images/person.png')} size={22} tint={color.purple} />
                  <TextInput
                    accessibilityLabel="Your name"
                    autoCapitalize="words"
                    autoComplete="name"
                    cursorColor={color.purple}
                    maxFontSizeMultiplier={1.2}
                    maxLength={40}
                    onChangeText={setName}
                    onSubmitEditing={() => finish()}
                    placeholder="Full name"
                    placeholderTextColor="#A9A4C9"
                    ref={nameInput}
                    returnKeyType="done"
                    style={styles.input}
                    value={name}
                    {...focus}
                  />
                </>
              )}
            </Field>
            <View style={[styles.row, styles.extra]}>
              {nameValid && (
                <Appear>
                  <Label style={styles.greeting}>Nice to meet you, {firstName}! 👋</Label>
                </Appear>
              )}
            </View>
          </Step>
        </Animated.View>

        <View style={styles.error}>
          {error !== '' && (
            <Appear key={error}>
              <Label accessibilityLiveRegion="polite" style={styles.errorText}>
                {error}
              </Label>
            </Appear>
          )}
        </View>

        <Animated.View style={[styles.action, rise(3)]}>
          {step === NAME ? (
            <Button disabled={!nameValid} label="Start Exploring" onPress={finish} />
          ) : step === OTP ? (
            <Button
              busy={busy}
              disabled={code.length < OTP_LENGTH}
              icon={verified ? require('./images/check.png') : undefined}
              label={verified ? 'Verified' : 'Verify OTP'}
              onPress={() => enterCode(code)}
            />
          ) : (
            <Button
              busy={busy}
              disabled={!phoneValid || !agreed}
              label="Send OTP"
              onPress={requestCode}
            />
          )}
        </Animated.View>
      </Animated.View>

      {welcome.shown && (
        <>
          <Reveal at={reveal} x={welcome.x} y={welcome.y} />
          <Welcome name={welcome.name} />
        </>
      )}
    </Animated.View>
  )
}

/** One page of the form. The pages lie side by side and slide with `at`. */
function Step({
  active,
  at,
  index,
  children,
}: {
  active: boolean
  at: Animated.Value
  index: number
  children: ReactNode
}) {
  const { width } = useWindowDimensions()
  const inputRange = [index - 1, index, index + 1]
  return (
    <Animated.View
      aria-hidden={!active}
      pointerEvents={active ? 'auto' : 'none'}
      style={[
        styles.step,
        index !== PHONE && styles.nextStep,
        {
          opacity: at.interpolate({ extrapolate: 'clamp', inputRange, outputRange: [0, 1, 0] }),
          transform: [
            { translateX: at.interpolate({ inputRange, outputRange: [width, 0, -width] }) },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  )
}

/** Input box whose border lights up on focus. A tick pops in when the entry is valid. */
function Field({
  error,
  valid,
  children,
}: {
  error: boolean
  valid: boolean
  children: (focus: { onBlur: () => void; onFocus: () => void }) => ReactNode
}) {
  const focused = useAnimatedValue(0)
  const tick = useAnimatedValue(0)
  useEffect(() => {
    Animated.spring(tick, {
      friction: 5,
      tension: 120,
      toValue: valid ? 1 : 0,
      useNativeDriver: true,
    }).start()
  }, [tick, valid])
  const light = (toValue: number) =>
    Animated.timing(focused, { duration: 180, toValue, useNativeDriver: true }).start()

  return (
    <View style={styles.field}>
      <Animated.View style={[styles.fieldLight, { opacity: focused }]} />
      {error && <View style={styles.fieldError} />}
      {children({ onBlur: () => light(0), onFocus: () => light(1) })}
      <Animated.View style={[styles.tick, { opacity: tick, transform: [{ scale: tick }] }]}>
        <Icon source={require('./images/check.png')} size={14} tint={color.white} />
      </Animated.View>
    </View>
  )
}

/** Consent box. It nudges the user when the number is ready but the box is still empty. */
function Terms({
  agreed,
  hint,
  onChange,
}: {
  agreed: boolean
  hint: boolean
  onChange: (agreed: boolean) => void
}) {
  const fill = useAnimatedValue(0)
  const nudge = useAnimatedValue(1)
  useEffect(() => {
    Animated.spring(fill, {
      friction: 5,
      tension: 140,
      toValue: agreed ? 1 : 0,
      useNativeDriver: true,
    }).start()
  }, [agreed, fill])
  useEffect(() => {
    if (!hint || agreed) return
    const pulse = (toValue: number) =>
      Animated.timing(nudge, { duration: 170, toValue, useNativeDriver: true })
    const nudges = Animated.sequence([pulse(1.28), pulse(1), pulse(1.28), pulse(1)])
    nudges.start()
    return () => nudges.reset()
  }, [agreed, hint, nudge])

  return (
    // TODO: open the Terms & Conditions and Privacy Policy once the client supplies them.
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: agreed }}
      hitSlop={6}
      onPress={() => onChange(!agreed)}
      style={[styles.row, styles.extra]}
    >
      <Animated.View style={[styles.checkbox, { transform: [{ scale: nudge }] }]}>
        <Animated.View style={[styles.checkboxFill, { opacity: fill, transform: [{ scale: fill }] }]}>
          <Icon source={require('./images/check.png')} size={15} tint={color.white} />
        </Animated.View>
      </Animated.View>
      <Text maxFontSizeMultiplier={1.2} style={styles.terms}>
        I agree to the <Text style={styles.termsLink}>Terms & Conditions</Text> and{' '}
        <Text style={styles.termsLink}>Privacy Policy</Text>
      </Text>
    </Pressable>
  )
}

/** One OTP digit. It pops in when typed and turns green, box after box, when the OTP is right. */
function CodeBox({
  active,
  digit,
  error,
  order,
  verified,
}: {
  active: boolean
  digit: string
  error: boolean
  order: number
  verified: boolean
}) {
  const pop = useAnimatedValue(0)
  const green = useAnimatedValue(0)
  const caret = useAnimatedValue(0)
  useEffect(() => {
    pop.setValue(0)
    if (digit === '') return
    Animated.spring(pop, { friction: 5, tension: 160, toValue: 1, useNativeDriver: true }).start()
  }, [digit, pop])
  useEffect(() => {
    if (!verified) return
    Animated.spring(green, {
      delay: order * 60,
      friction: 7,
      tension: 120,
      toValue: 1,
      useNativeDriver: true,
    }).start()
  }, [green, order, verified])
  useEffect(() => {
    if (!active) return
    const blink = (toValue: number) =>
      Animated.timing(caret, { delay: 280, duration: 160, toValue, useNativeDriver: true })
    const blinking = Animated.loop(Animated.sequence([blink(1), blink(0)]))
    blinking.start()
    return () => blinking.reset()
  }, [active, caret])

  return (
    <View style={[styles.box, active && styles.boxActive, error && styles.boxError]}>
      {active && <Animated.View style={[styles.caret, { opacity: caret }]} />}
      <Animated.Text
        maxFontSizeMultiplier={1.2}
        style={[styles.digit, { opacity: pop, transform: [{ scale: pop }] }]}
      >
        {digit}
      </Animated.Text>
      <Animated.View style={[styles.boxGreen, { opacity: green, transform: [{ scale: green }] }]}>
        <Text maxFontSizeMultiplier={1.2} style={[styles.digit, styles.digitVerified]}>
          {digit}
        </Text>
      </Animated.View>
    </View>
  )
}

function Welcome({ name }: { name: string }) {
  const badge = useAnimatedValue(0)
  useEffect(() => {
    Animated.spring(badge, {
      delay: 420,
      friction: 4,
      tension: 60,
      toValue: 1,
      useNativeDriver: true,
    }).start()
  }, [badge])
  return (
    <View accessibilityLiveRegion="polite" style={styles.welcome}>
      <Animated.View style={[styles.badge, { opacity: badge, transform: [{ scale: badge }] }]}>
        <Icon source={require('./images/check.png')} size={52} tint={color.purple} />
      </Animated.View>
      <Appear delay={560}>
        <Label style={styles.welcomeTitle}>Welcome, {name}!</Label>
      </Appear>
      <Appear delay={680}>
        <Label style={styles.welcomeText}>Everything you need is one tap away</Label>
      </Appear>
    </View>
  )
}

/** Height of the form without the phone's navigation bar. */
const FORM = 313
/** Extra sheet below the screen edge, so no gap shows while it bounces or the keyboard closes. */
const SHEET_SPARE = 400

const styles = StyleSheet.create({
  screen: { backgroundColor: color.purple, inset: 0, overflow: 'hidden', position: 'absolute' },
  background: { height: '100%', position: 'absolute', width: '100%' },
  hero: { alignItems: 'center', flex: 1, justifyContent: 'center' },

  sheet: {
    backgroundColor: color.white,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    boxShadow: '0px -10px 30px #1B056640',
    marginBottom: -SHEET_SPARE,
    overflow: 'hidden',
    paddingTop: 18,
  },
  progress: { flexDirection: 'row', gap: 6, justifyContent: 'center', marginBottom: 16 },
  progressBar: {
    backgroundColor: color.line,
    borderRadius: 2,
    height: 4,
    overflow: 'hidden',
    width: 34,
  },
  progressFill: { backgroundColor: color.purple, borderRadius: 2, height: 4, width: 34 },

  step: { paddingHorizontal: 24 },
  nextStep: { left: 0, position: 'absolute', right: 0, top: 0 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  title: { color: '#00002B', fontSize: 25, fontWeight: '800', letterSpacing: -0.2 },
  subtitle: { color: color.textMuted, flexShrink: 1, fontSize: 14, marginTop: 2 },
  link: { color: color.purple, fontSize: 14, fontWeight: '700' },
  extra: { justifyContent: 'space-between', marginTop: 14, minHeight: 38 },
  hint: { color: color.textMuted, fontSize: 13.5 },
  test: { color: color.success, fontSize: 12.5, fontWeight: '700' },
  greeting: { color: color.purple, fontSize: 15, fontWeight: '700' },

  field: {
    alignItems: 'center',
    backgroundColor: color.field,
    borderColor: color.line,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    height: 58,
    marginTop: 18,
    paddingHorizontal: 16,
  },
  fieldLight: {
    backgroundColor: color.white,
    borderColor: color.purple,
    borderRadius: 18,
    borderWidth: 1.6,
    boxShadow: `0px 4px 16px ${color.purple}2E`,
    inset: -1,
    position: 'absolute',
  },
  fieldError: {
    borderColor: color.error,
    borderRadius: 18,
    borderWidth: 1.6,
    inset: -1,
    position: 'absolute',
  },
  country: { color: '#00002B', fontSize: 17, fontWeight: '700' },
  divider: { backgroundColor: '#CFC8EC', height: 24, width: 1 },
  input: { color: '#00002B', flex: 1, fontSize: 17, fontWeight: '600', height: 56, padding: 0 },
  phone: { fontSize: 18.5, letterSpacing: 1.2 },
  tick: {
    alignItems: 'center',
    backgroundColor: color.success,
    borderRadius: 12,
    height: 24,
    justifyContent: 'center',
    width: 24,
  },

  checkbox: {
    backgroundColor: color.field,
    borderColor: '#B9AEE6',
    borderRadius: 7,
    borderWidth: 1.6,
    height: 23,
    width: 23,
  },
  checkboxFill: {
    alignItems: 'center',
    backgroundColor: color.purple,
    borderRadius: 7,
    inset: -1.6,
    justifyContent: 'center',
    position: 'absolute',
  },
  terms: { color: color.textMuted, flex: 1, fontSize: 13, lineHeight: 18.5 },
  termsLink: { color: color.purple, fontWeight: '700' },

  boxes: { flexDirection: 'row', gap: 9, marginTop: 18 },
  box: {
    alignItems: 'center',
    backgroundColor: color.field,
    borderColor: color.line,
    borderRadius: 16,
    borderWidth: 1.6,
    flex: 1,
    height: 58,
    justifyContent: 'center',
  },
  boxActive: { backgroundColor: color.white, borderColor: color.purple },
  boxError: { borderColor: color.error },
  boxGreen: {
    alignItems: 'center',
    backgroundColor: color.success,
    borderRadius: 16,
    inset: -1.6,
    justifyContent: 'center',
    position: 'absolute',
  },
  caret: {
    backgroundColor: color.purple,
    borderRadius: 1,
    height: 24,
    position: 'absolute',
    width: 2,
  },
  digit: { color: '#00002B', fontSize: 23, fontWeight: '800' },
  digitVerified: { color: color.white },
  hiddenInput: { inset: 0, opacity: 0, position: 'absolute' },

  error: { height: 22, justifyContent: 'center', paddingHorizontal: 24 },
  errorText: { color: color.error, fontSize: 13, fontWeight: '600' },
  action: { marginTop: 2, paddingHorizontal: 24 },

  welcome: { alignItems: 'center', gap: 8, inset: 0, justifyContent: 'center', position: 'absolute' },
  badge: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderRadius: 48,
    boxShadow: '0px 14px 34px #1B056699',
    height: 96,
    justifyContent: 'center',
    marginBottom: 14,
    width: 96,
  },
  welcomeTitle: { color: color.white, fontSize: 28, fontWeight: '800' },
  welcomeText: { color: '#DCCFFF', fontSize: 15 },
})
