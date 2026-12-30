/**
 * The one login of every partner: the mobile number, then the code from the SMS.
 * What they sell is chosen after it, in `src/signup`. The login is saved by `checkOtp` in `src/auth.ts`.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { BackHandler, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StatusBar, StyleSheet, Text as NativeText, View, useWindowDimensions } from 'react-native'
import type { LayoutChangeEvent, ScrollViewInstance } from 'react-native'
import { OTP_LENGTH, phoneSchema } from '@shared/contracts/accounts'
import { ApiRequestError } from '@shared/contracts/http'
import { ArrowLeft } from 'lucide-react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { BrandLogo } from '../BrandLogo'
import { checkOtp, sendOtp } from '../auth'
import type { User } from '../auth'
import { Action } from '../signup/fields'
import { colors } from '../theme'
import { Link, RoundButton, Text } from '../ui'
import { messageOf, useBusy } from '../useLoad'
import { Showcase } from './Showcase'
import { CodeBoxes, Countdown, ErrorText, PhoneField, TermsCheck, prettyPhone } from './ui'

export type AuthFlowProps = {
  /** Called once, when the partner is logged in. */
  onDone: (user: User) => void
}

const validPhone = /^[6-9]\d{9}$/
/** How long the button waits after a failed send: as long as the server's own wait, or a moment when nothing answered. */
const HOLD_SECONDS = 30
const RETRY_SECONDS = 5

export function AuthFlow({ onDone }: AuthFlowProps) {
  const { top, bottom } = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  const [isCodeStep, setIsCodeStep] = useState(false)
  const [phone, setPhone] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  /** Grows with every refused code, so the boxes shake each time. */
  const [refusals, setRefusals] = useState(0)
  /**
   * The number of the last send, and the time from which another code may be asked for.
   * `failed`: nothing was sent. `unsure`: the server says a code was asked for a moment ago.
   */
  const [sent, setSent] = useState<{ to: string; resendAt: number; failed?: boolean; unsure?: boolean }>({ to: '', resendAt: 0 })
  const [wait, setWait] = useState(0)
  const [busy, run] = useBusy()
  const isDone = useRef(false)

  // Counted from the clock, so the seconds stay right after the app was in the background.
  useEffect(() => {
    if (!sent.resendAt) return
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((sent.resendAt - Date.now()) / 1000))
      setWait(left)
      if (!left) clearInterval(timer)
    }, 500)
    return () => clearInterval(timer)
  }, [sent.resendAt])

  // Where the parts of the screen are, to bring the button above the keyboard.
  const scroller = useRef<ScrollViewInstance>(null)
  const place = useRef({ isKeyboardOpen: false, view: 0, form: 0, action: 0 })
  const showAction = useCallback(() => {
    const { isKeyboardOpen, view, form, action } = place.current
    if (isKeyboardOpen && view > 0) scroller.current?.scrollTo({ animated: true, y: Math.max(0, form + action + 16 - view) })
  }, [])
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      place.current.isKeyboardOpen = true
      clearTimeout(timer)
      timer = setTimeout(showAction, 80) // after the screen has made room for the keyboard
    })
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      place.current.isKeyboardOpen = false
    })
    return () => {
      shown.remove()
      hidden.remove()
      clearTimeout(timer)
    }
  }, [showAction])
  const viewLaidOut = (event: LayoutChangeEvent) => {
    place.current.view = event.nativeEvent.layout.height
    showAction()
  }
  const formLaidOut = (event: LayoutChangeEvent) => {
    place.current.form = event.nativeEvent.layout.y
  }
  const actionLaidOut = (event: LayoutChangeEvent) => {
    const { y, height: tall } = event.nativeEvent.layout
    place.current.action = y + tall
  }

  /** One step back: from the code to the number. Not while the server is being asked. */
  const goBack = useCallback(() => {
    if (busy) return
    setError('')
    setCode('')
    setIsCodeStep(false)
  }, [busy])

  // The phone's back button steps back through the flow instead of closing the app. A browser has no such button.
  useEffect(() => {
    if (!isCodeStep || Platform.OS === 'web') return
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      goBack()
      return true
    })
    return () => button.remove()
  }, [isCodeStep, goBack])

  /** Starts the countdown to the next send. */
  const hold = (seconds: number, to: string, state: { failed?: boolean; unsure?: boolean } = {}) => {
    setSent({ ...state, resendAt: Date.now() + seconds * 1000, to })
    setWait(seconds)
  }

  /** One request at a time (`run` drops every tap while it is busy), and no new one while the countdown runs. */
  const send = (isResend: boolean) => {
    const checked = phoneSchema.safeParse(phone)
    if (!checked.success) return setError(checked.error.issues[0]?.message ?? 'Enter a valid 10-digit phone number.')
    // The code sent a moment ago still works, and the server refuses to send another one this soon.
    if (checked.data === sent.to && wait > 0) {
      if (sent.failed || isResend) return
      setError('')
      return setIsCodeStep(true)
    }
    void run(async () => {
      setError('')
      try {
        const { resendAfterSeconds } = await sendOtp(checked.data)
        hold(resendAfterSeconds, checked.data)
        setCode('')
        setIsCodeStep(true)
      } catch (e) {
        const reason = e instanceof ApiRequestError ? e.code : undefined
        // Asked twice, for example when the first answer was lost on the way: the code may be on the phone already.
        if (reason === 'OTP_COOLDOWN') {
          hold(HOLD_SECONDS, checked.data, { unsure: true })
          setCode('')
          return setIsCodeStep(true)
        }
        hold(e instanceof ApiRequestError ? HOLD_SECONDS : RETRY_SECONDS, checked.data, { failed: true })
        setError(messageOf(e))
      }
    })
  }

  const verify = () => {
    if (code.length !== OTP_LENGTH || isDone.current) return
    void run(async () => {
      setError('')
      try {
        const found = await checkOtp(sent.to, code)
        isDone.current = true
        onDone(found)
      } catch (e) {
        // A refused code is cleared for the next try. With no connection it stays, to send it again.
        if (e instanceof ApiRequestError) setCode('')
        setError(messageOf(e))
        setRefusals((count) => count + 1)
      }
    })
  }

  const held = sent.failed && phone === sent.to && wait > 0
  const canSend = validPhone.test(phone) && agreed && !held

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.screen}>
      <StatusBar barStyle="dark-content" />
      <ScrollView
        bounces={false}
        contentContainerStyle={[styles.grow, { paddingBottom: bottom + 24 }]}
        keyboardShouldPersistTaps="handled"
        onLayout={viewLaidOut}
        ref={scroller}
        showsVerticalScrollIndicator={false}
      >
        {!isCodeStep && <Showcase height={Math.round(Math.min(height * 0.4, 380))} />}
        {isCodeStep ? (
          <View key="code" onLayout={formLaidOut} style={[styles.form, { paddingTop: top + 8 }]}>
            <RoundButton icon={ArrowLeft} label="Back" onPress={goBack} />
            <View style={styles.words}>
              <NativeText accessibilityRole="header" maxFontSizeMultiplier={1.3} style={styles.title}>Enter the code</NativeText>
              <NativeText style={styles.about}>
                {sent.unsure ? 'A code was asked for a moment ago for ' : `We sent ${OTP_LENGTH} digits by SMS to `}
                <NativeText style={styles.strong}>+91 {prettyPhone(sent.to)}</NativeText>
                {sent.unsure ? '. Enter it, or ask for a new one when the time is up.' : ''}
              </NativeText>
              <Link disabled={busy} label="Change number" onPress={goBack} />
            </View>
            <View style={styles.code}>
              <CodeBoxes
                error={error !== ''}
                length={OTP_LENGTH}
                onChange={(next) => {
                  if (busy) return // the code being checked stays in the boxes
                  setCode(next)
                  if (next !== '') setError('')
                }}
                onSubmit={verify}
                shake={refusals}
                value={code}
              />
              {error !== '' && <ErrorText>{error}</ErrorText>}
              {__DEV__ && <Text size="caption" tone="success">On a test server the code is 123456.</Text>}
            </View>
            <View onLayout={actionLaidOut}>
              <Action busy={busy} disabled={code.length !== OTP_LENGTH} label={busy ? 'Checking the code' : 'Continue'} onPress={verify} />
            </View>
            <View style={styles.resend}>
              {wait > 0 ? <Countdown seconds={wait} /> : <Link disabled={busy} label="Send a new code" onPress={() => send(true)} />}
            </View>
          </View>
        ) : (
          <View key="phone" onLayout={formLaidOut} style={styles.form}>
            <View style={styles.words}>
              <BrandLogo size={52} />
              <NativeText accessibilityRole="header" maxFontSizeMultiplier={1.3} style={styles.title}>Bring your business to Infinity</NativeText>
              <NativeText style={styles.about}>New or already a partner, start with your mobile number. We send you a code by SMS.</NativeText>
            </View>
            <PhoneField
              error={error}
              onChange={(next) => {
                if (busy) return // the number being sent stays in the field
                setPhone(next)
                setError('')
              }}
              onSubmit={() => {
                if (canSend) send(false)
              }}
              value={phone}
            />
            <TermsCheck checked={agreed} disabled={busy} onChange={setAgreed} />
            <View onLayout={actionLaidOut}>
              <Action busy={busy} disabled={!canSend} label={busy ? 'Sending the code' : held ? `Try again in ${wait}s` : 'Get the code'} onPress={() => send(false)} />
            </View>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.surface, flex: 1 },
  grow: { flexGrow: 1 },
  form: { gap: 20, paddingHorizontal: 22, paddingTop: 20 },
  words: { gap: 6 },
  title: { color: colors.text, fontSize: 27, fontWeight: '800', lineHeight: 34 },
  about: { color: colors.textSecondary, fontSize: 15, lineHeight: 22 },
  strong: { color: colors.text, fontWeight: '700' },
  code: { gap: 8 },
  resend: { alignItems: 'center', minHeight: 32 },
})
