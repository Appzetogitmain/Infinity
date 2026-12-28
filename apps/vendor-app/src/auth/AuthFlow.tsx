/**
 * The one login of every partner: the mobile number, then the code from the SMS.
 * What they sell is chosen after it, in `src/signup`. The login is saved by `checkOtp` in `src/auth.ts`.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { BackHandler, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StatusBar, StyleSheet, View, useWindowDimensions } from 'react-native'
import type { LayoutChangeEvent, ScrollViewInstance } from 'react-native'
import { OTP_LENGTH, phoneSchema } from '@shared/contracts/accounts'
import { ApiRequestError } from '@shared/contracts/http'
import { Handshake, Send, User as UserIcon } from 'lucide-react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { checkOtp, sendOtp } from '../auth'
import type { User } from '../auth'
import { colors } from '../theme'
import { Button, Link, Text } from '../ui'
import { messageOf, useBusy } from '../useLoad'
import { commonPhoto } from './kinds'
import { Centered, CodeBoxes, ErrorText, Hero, PhoneField, Sheet, Steps, StepTitle, TermsCheck, TimerPill, TrustNote, prettyPhone } from './ui'

export type AuthFlowProps = {
  /** Called once, when the partner is logged in. */
  onDone: (user: User) => void
}

const validPhone = /^[6-9]\d{9}$/
/** How long the button waits after a failed send: as long as the server's own wait, or a moment when nothing answered. */
const HOLD_SECONDS = 30
const RETRY_SECONDS = 5

export function AuthFlow({ onDone }: AuthFlowProps) {
  const { bottom } = useSafeAreaInsets()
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
  const place = useRef({ isKeyboardOpen: false, view: 0, sheet: 0, form: 0, action: 0 })
  const showAction = useCallback(() => {
    const { isKeyboardOpen, view, sheet, form, action } = place.current
    if (isKeyboardOpen && view > 0) scroller.current?.scrollTo({ animated: true, y: Math.max(0, sheet + form + action + 16 - view) })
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
  const sheetLaidOut = (event: LayoutChangeEvent) => {
    place.current.sheet = event.nativeEvent.layout.y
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
      <StatusBar barStyle="light-content" />
      <ScrollView
        bounces={false}
        contentContainerStyle={styles.grow}
        keyboardShouldPersistTaps="handled"
        onLayout={viewLaidOut}
        ref={scroller}
        showsVerticalScrollIndicator={false}
      >
        {isCodeStep ? (
          <Hero height={Math.round(height * 0.32)} image={commonPhoto} onBack={goBack} subtitle="One quick step and you are in." title="Verify Your Number" />
        ) : (
          <Hero height={Math.round(height * 0.46)} icon={Handshake} image={commonPhoto} leaves subtitle="One login for every service you offer." title="Join as a Partner" />
        )}
        <Sheet bottom={bottom} onLayout={sheetLaidOut}>
          <Steps at={isCodeStep ? 1 : 0} />
          {isCodeStep ? (
            <View key="code" onLayout={formLaidOut} style={styles.form}>
              <StepTitle title={`Enter the ${OTP_LENGTH}-digit Code`}>
                {sent.unsure
                  ? `A code was asked for +91 ${prettyPhone(sent.to)} a moment ago. Enter it, or resend when the timer ends.`
                  : `Sent to +91 ${prettyPhone(sent.to)}`}
              </StepTitle>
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
                {error !== '' && <ErrorText center>{error}</ErrorText>}
                {__DEV__ && (
                  <Centered>
                    <Text size="caption" tone="success">On a test server the code is 123456.</Text>
                  </Centered>
                )}
              </View>
              <View onLayout={actionLaidOut} style={styles.action}>
                <Button busy={busy} disabled={code.length !== OTP_LENGTH} label={busy ? 'Verifying...' : 'Verify & continue'} onPress={verify} />
              </View>
              <Centered>
                {wait > 0 ? <TimerPill seconds={wait} /> : <Link disabled={busy} label="Resend code" onPress={() => send(true)} />}
              </Centered>
              <Centered>
                <Link disabled={busy} label="Wrong number? Change it" onPress={goBack} />
              </Centered>
            </View>
          ) : (
            <View key="phone" onLayout={formLaidOut} style={styles.form}>
              <StepTitle icon={UserIcon} title="Log In or Sign Up">
                Enter your mobile number. We will send you a {OTP_LENGTH}-digit code by SMS.
              </StepTitle>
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
              <View onLayout={actionLaidOut} style={styles.action}>
                <Button busy={busy} disabled={!canSend} icon={Send} label={busy ? 'Sending...' : held ? `Try again in ${wait}s` : 'Send OTP'} onPress={() => send(false)} />
              </View>
              <TrustNote>New here? After the code you add your details and choose your services. Already a partner? The code logs you in.</TrustNote>
            </View>
          )}
        </Sheet>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.surface, flex: 1 },
  grow: { flexGrow: 1 },
  form: { marginTop: 18 },
  code: { marginBottom: 8, marginTop: 26 },
  action: { marginTop: 20 },
})
