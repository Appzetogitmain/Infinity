/**
 * Everything a partner sees before the app opens: the kind of partner, the mobile number, then the code from the SMS.
 *
 * In `App.tsx`:
 *
 *   import { AuthFlow } from './src/auth/index' // not './src/auth': that is the file `src/auth.ts`
 *   import type { PartnerType } from './src/partners'
 *
 *   {user === undefined ? (
 *     <Loading />
 *   ) : user && type ? (
 *     <HomeScreen onChangeType={() => chooseType(undefined)} onLogout={() => void logout()} type={type} user={user} />
 *   ) : (
 *     <AuthFlow
 *       onDone={(next, kind) => {
 *         setUser(next)
 *         chooseType(kind)
 *       }}
 *       user={user}
 *     />
 *   )}
 *
 * The login is saved by `checkOtp` in `src/auth.ts`, as before. The kind is saved by `chooseType` in `App.tsx`, as before.
 * With `user` given (logged in, "Choose another kind") only the first screen is shown and the number is not asked again.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { BackHandler, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StatusBar, StyleSheet, View, useWindowDimensions } from 'react-native'
import type { LayoutChangeEvent, ScrollViewInstance } from 'react-native'
import { OTP_LENGTH, phoneSchema } from '@shared/contracts/accounts'
import { ApiRequestError } from '@shared/contracts/http'
import { Send, User as UserIcon } from 'lucide-react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { checkOtp, sendOtp } from '../auth'
import type { User } from '../auth'
import type { PartnerType } from '../partners'
import { colors } from '../theme'
import { Button, Link, Text } from '../ui'
import { messageOf, useBusy } from '../useLoad'
import { KindStep } from './KindStep'
import { commonPhoto, kinds } from './kinds'
import { Centered, CodeBoxes, ErrorText, Hero, PhoneField, Sheet, Steps, StepTitle, TermsCheck, TimerPill, TrustNote, prettyPhone } from './ui'

export type AuthFlowProps = {
  /** Someone who is logged in already and only has to choose the kind of partner. Leave out, or null, for a full login. */
  user?: User | null | undefined
  /** Called once, when the partner is logged in and the kind is known. */
  onDone: (user: User, partnerType: PartnerType) => void
}

const validPhone = /^[6-9]\d{9}$/
/** How long the button waits after a failed send: as long as the server's own wait, or a moment when nothing answered. */
const HOLD_SECONDS = 30
const RETRY_SECONDS = 5

export function AuthFlow({ user, onDone }: AuthFlowProps) {
  const { bottom } = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  const [kind, setKind] = useState<PartnerType>()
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

  /** One step back: the code to the number, the number to the kinds. Not while the server is being asked. */
  const goBack = useCallback(() => {
    if (busy) return
    setError('')
    setCode('')
    if (isCodeStep) setIsCodeStep(false)
    else setKind(undefined)
  }, [busy, isCodeStep])

  // The phone's back button steps back through the flow instead of closing the app. A browser has no such button.
  useEffect(() => {
    if (!kind || Platform.OS === 'web') return
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      goBack()
      return true
    })
    return () => button.remove()
  }, [kind, goBack])

  const choose = (next: PartnerType) => {
    if (!user) return setKind(next)
    if (isDone.current) return
    isDone.current = true
    onDone(user, next)
  }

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
    if (!kind || code.length !== OTP_LENGTH || isDone.current) return
    void run(async () => {
      setError('')
      try {
        const found = await checkOtp(sent.to, code)
        isDone.current = true
        onDone(found, kind)
      } catch (e) {
        // A refused code is cleared for the next try. With no connection it stays, to send it again.
        if (e instanceof ApiRequestError) setCode('')
        setError(messageOf(e))
        setRefusals((count) => count + 1)
      }
    })
  }

  if (!kind) return <KindStep onChoose={choose} signedIn={Boolean(user)} />

  const { name, photo, pitch } = kinds[kind]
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
          <Hero height={Math.round(height * 0.46)} image={photo} leaves onBack={goBack} subtitle={pitch} title={name} />
        )}
        <Sheet bottom={bottom} onLayout={sheetLaidOut}>
          <Steps at={isCodeStep ? 2 : 1} />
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
              <TrustNote>New here? You will fill in your registration after the code. Already registered? The code logs you in.</TrustNote>
              <Centered>
                <Link disabled={busy} label="Choose another business" onPress={goBack} />
              </Centered>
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
