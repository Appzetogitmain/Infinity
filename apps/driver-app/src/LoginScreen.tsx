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
  StyleSheet,
  Text,
  TextInput,
  View,
  useAnimatedValue,
  useWindowDimensions,
} from 'react-native'
import type { TextInputInstance } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ApiRequestError } from '@shared/contracts/http'
import { VehicleShow } from './Vehicles'
import { TEST_CODE, checkOtp, sendOtp, showPhone } from './auth'
import type { Session } from './auth'
import { rules } from './rules'
import { Appear, Button, Field, Label, color } from './ui'
import { messageOf } from './useLoad'

const PHONE = 0
const OTP = 1
const OTP_LENGTH = 6
const RESEND_SECONDS = 30
/** The shorter wait when nothing answered. */
const RETRY_SECONDS = 5

/** Mobile number, then OTP, below the city at night and the vehicles of the app. */
export function LoginScreen({ onLogin }: { onLogin: (session: Session) => void }) {
  const insets = useSafeAreaInsets()
  const [step, setStep] = useState(PHONE)
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [verified, setVerified] = useState(false)
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [wait, setWait] = useState(0)
  /** The number of the last send. `failed`: nothing was sent to it. */
  const [sent, setSent] = useState({ to: '', failed: false })
  /** Set at once, unlike `busy`, so taps in the same moment ask the server only once. */
  const asking = useRef(false)
  const codeInput = useRef<TextInputInstance>(null)

  const open = useAnimatedValue(0)
  const slide = useAnimatedValue(PHONE) // step in view
  const lift = useAnimatedValue(0) // keyboard height
  const shake = useAnimatedValue(0)
  const fade = useAnimatedValue(1)

  useEffect(() => {
    Animated.spring(open, { friction: 9, tension: 38, toValue: 1, useNativeDriver: true }).start()
  }, [open])

  useEffect(() => {
    const move = (toValue: number) =>
      Animated.spring(lift, { bounciness: 2, speed: 16, toValue, useNativeDriver: true }).start()
    const shown = Keyboard.addListener('keyboardDidShow', (e) => move(e.endCoordinates.height))
    const hidden = Keyboard.addListener('keyboardDidHide', () => move(0))
    return () => {
      shown.remove()
      hidden.remove()
    }
  }, [lift])

  useEffect(() => {
    if (wait === 0) return
    const timer = setTimeout(() => setWait(wait - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])

  const goTo = (next: number) => {
    setStep(next)
    setError(undefined)
    Animated.spring(slide, { friction: 10, tension: 55, toValue: next, useNativeDriver: true }).start()
    if (next === OTP) codeInput.current?.focus()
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

  const showCodeStep = () => {
    setSent({ to: phone, failed: false })
    setCode('')
    setWait(RESEND_SECONDS)
    goTo(OTP)
  }

  const requestCode = async () => {
    if (asking.current) return
    // Asked a moment ago: that code still works, and the server refuses another one this soon.
    if (phone === sent.to && wait > 0) {
      if (!sent.failed) goTo(OTP)
      return
    }
    asking.current = true
    setBusy(true)
    try {
      await sendOtp(phone)
      showCodeStep()
    } catch (e) {
      // For example when the first answer was lost on the way: the code may be on the phone already.
      if (e instanceof ApiRequestError && e.code === 'OTP_COOLDOWN') showCodeStep()
      else {
        setSent({ to: phone, failed: true })
        setWait(e instanceof ApiRequestError ? RESEND_SECONDS : RETRY_SECONDS)
        fail(messageOf(e))
      }
    }
    asking.current = false
    setBusy(false)
  }

  const enterCode = async (text: string) => {
    const next = text.replace(/\D/g, '').slice(0, OTP_LENGTH)
    setCode(next)
    setError(undefined)
    if (next.length < OTP_LENGTH || asking.current || verified) return
    asking.current = true
    setBusy(true)
    const session = await checkOtp(phone, next).catch((e: unknown) => messageOf(e))
    setBusy(false)
    // A code that worked keeps the lock, so it is never sent a second time.
    asking.current = typeof session !== 'string'
    if (typeof session !== 'string') {
      setVerified(true)
      Keyboard.dismiss()
      Animated.timing(fade, {
        delay: 800, // time to see the boxes turn green
        duration: 350,
        toValue: 0,
        useNativeDriver: true,
      }).start(() => onLogin(session))
    } else {
      setCode('')
      fail(session)
    }
  }

  const phoneValid = rules.phone.error(phone) === ''
  const held = sent.failed && phone === sent.to && wait > 0

  return (
    <Animated.View needsOffscreenAlphaCompositing style={[styles.screen, { opacity: fade }]}>
      <Image source={require('./images/night.jpg')} style={styles.background} />
      <Animated.View
        style={[styles.fill, { transform: [{ translateY: Animated.multiply(lift, -1) }] }]}
      >
        <View style={styles.hero}>
          <Animated.View
            style={{
              opacity: Animated.multiply(
                open,
                lift.interpolate({ extrapolate: 'clamp', inputRange: [0, 140], outputRange: [1, 0] })
              ),
              paddingTop: insets.top + 34,
              transform: [
                { translateY: open.interpolate({ inputRange: [0, 1], outputRange: [30, 0] }) },
              ],
            }}
          >
            <Label style={styles.headline}>Drive Your Way.</Label>
            <Label style={styles.headline}>
              Earn <Text style={styles.accent}>Every</Text> Day.
            </Label>
            <Label style={styles.tagline}>Cab • Auto • Bike</Label>
          </Animated.View>
          <VehicleShow />
        </View>

        <Animated.View
          style={[
            styles.sheet,
            {
              paddingBottom: SHEET_SPARE + insets.bottom + 18,
              transform: [
                { translateY: open.interpolate({ inputRange: [0, 1], outputRange: [380, 0] }) },
              ],
            },
          ]}
        >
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
              <Label style={styles.title}>Start driving</Label>
              <Label style={styles.subtitle}>Log in or sign up with your mobile number</Label>
              <View style={styles.entry}>
                <Field
                  autoComplete="tel-national"
                  icon={require('./images/phone.png')}
                  keyboardType="number-pad"
                  label="Mobile number"
                  onChangeText={(text) => {
                    if (asking.current) return // the number being sent stays in the field
                    setPhone(rules.phone.clean(text))
                    setError(undefined)
                  }}
                  placeholder="10-digit number"
                  prefix="+91"
                  valid={phoneValid}
                  value={showPhone(phone)}
                />
              </View>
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
                    active={step === OTP && !verified && i === code.length}
                    digit={code[i] ?? ''}
                    error={error !== undefined}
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
                  onChangeText={(text) => void enterCode(text)}
                  ref={codeInput}
                  style={styles.hiddenInput}
                  textContentType="oneTimeCode"
                  value={code}
                />
              </View>
              <View style={[styles.row, styles.resend]}>
                {wait > 0 ? (
                  <Label style={styles.hint}>Resend OTP in 0:{String(wait).padStart(2, '0')}</Label>
                ) : (
                  <Pressable accessibilityRole="button" hitSlop={12} onPress={() => void requestCode()}>
                    <Label style={styles.link}>Resend OTP</Label>
                  </Pressable>
                )}
                {__DEV__ && <Label style={styles.test}>Test build: use {TEST_CODE}</Label>}
              </View>
            </Step>
          </Animated.View>

          <View style={styles.error}>
            {error !== undefined && (
              <Appear key={error}>
                <Label accessibilityLiveRegion="polite" style={styles.errorText}>
                  {error}
                </Label>
              </Appear>
            )}
          </View>

          <View style={styles.action}>
            {step === OTP ? (
              <Button
                busy={busy}
                disabled={code.length < OTP_LENGTH}
                icon={verified ? require('./images/check.png') : undefined}
                label={verified ? 'Verified' : 'Verify OTP'}
                onPress={() => void enterCode(code)}
              />
            ) : (
              <Button
                busy={busy}
                disabled={!phoneValid || held}
                label={held ? `Try again in ${wait}s` : 'Send OTP'}
                onPress={() => void requestCode()}
              />
            )}
          </View>
        </Animated.View>
      </Animated.View>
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

  return (
    <View style={[styles.box, active && styles.boxActive, error && styles.boxError]}>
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

/** Extra sheet below the screen edge, so no gap shows while it bounces or the keyboard closes. */
const SHEET_SPARE = 400

const styles = StyleSheet.create({
  fill: { flex: 1 },
  screen: { backgroundColor: color.night, flex: 1, overflow: 'hidden' },
  background: { height: '100%', position: 'absolute', width: '100%' },
  hero: { flex: 1, marginBottom: -28 }, // the picture runs on behind the round corners of the sheet
  headline: {
    color: color.white,
    fontSize: 33,
    fontWeight: '800',
    includeFontPadding: false,
    letterSpacing: -0.3,
    lineHeight: 41,
    paddingHorizontal: 26,
  },
  accent: { color: color.yellow },
  tagline: {
    color: '#E6DFC9',
    fontSize: 14.5,
    fontWeight: '600',
    letterSpacing: 0.6,
    marginTop: 9,
    paddingHorizontal: 26,
  },

  sheet: {
    backgroundColor: color.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    marginBottom: -SHEET_SPARE,
    overflow: 'hidden',
    paddingTop: 26,
  },
  step: { paddingHorizontal: 24 },
  nextStep: { left: 0, position: 'absolute', right: 0, top: 0 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  title: { color: color.text, fontSize: 25, fontWeight: '800', letterSpacing: -0.2 },
  subtitle: { color: color.textMuted, flexShrink: 1, fontSize: 14, marginTop: 2 },
  entry: { marginTop: 20 },
  link: { color: color.amber, fontSize: 14, fontWeight: '700' },
  resend: { justifyContent: 'space-between', marginTop: 12, minHeight: 28 },
  hint: { color: color.textMuted, fontSize: 13.5 },
  test: { color: color.success, fontSize: 12.5, fontWeight: '700' },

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
  boxActive: {
    backgroundColor: color.white,
    borderColor: color.yellow,
    boxShadow: `0px 4px 14px ${color.yellow}40`,
  },
  boxError: { borderColor: color.error },
  boxGreen: {
    alignItems: 'center',
    backgroundColor: color.success,
    borderRadius: 16,
    inset: -1.6,
    justifyContent: 'center',
    position: 'absolute',
  },
  digit: { color: color.text, fontSize: 23, fontWeight: '800' },
  digitVerified: { color: color.white },
  hiddenInput: { inset: 0, opacity: 0, position: 'absolute' },

  error: { height: 38, justifyContent: 'center', paddingHorizontal: 24 },
  errorText: { color: color.error, fontSize: 13, fontWeight: '600' },
  action: { paddingHorizontal: 24 },
})
