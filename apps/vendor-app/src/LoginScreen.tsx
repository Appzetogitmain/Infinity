import { useEffect, useState } from 'react'
import { Image, StyleSheet, View } from 'react-native'
import { OTP_LENGTH, phoneSchema } from '@shared/contracts/accounts'
import { spacing } from '@shared/tokens'
import { checkOtp, sendOtp } from './auth'
import type { User } from './auth'
import { Link, Page, Button, Input, Text } from './ui'
import { messageOf } from './useLoad'

/** Login with a phone number and the code sent to it. */
export function LoginScreen({ onLogin, onChangeType }: { onLogin: (user: User) => void; onChangeType: () => void }) {
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [isSent, setIsSent] = useState(false)
  const [wait, setWait] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!wait) return
    const timer = setTimeout(() => setWait(wait - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])

  const run = async (action: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (e) {
      setError(messageOf(e))
    }
    setBusy(false)
  }

  const send = () => {
    const checked = phoneSchema.safeParse(phone)
    if (!checked.success) return setError(checked.error.issues[0]?.message ?? '')
    void run(async () => {
      const { resendAfterSeconds } = await sendOtp(checked.data)
      setPhone(checked.data)
      setCode('')
      setIsSent(true)
      setWait(resendAfterSeconds)
    })
  }
  const check = () => void run(async () => onLogin(await checkOtp(phone, code)))

  return (
    <Page onBack={onChangeType} title="Restaurant Partner">
      {/* eslint-disable-next-line @typescript-eslint/no-require-imports -- React Native loads images with require() */}
      <Image source={require('./assets/login_restaurant.webp')} style={styles.photo} />
      <View style={styles.intro}>
        <Text size="title">{isSent ? 'Enter the code' : 'Log in'}</Text>
        <Text tone="muted">{isSent ? `We sent a ${OTP_LENGTH}-digit code to +91 ${phone}.` : 'Run your restaurant from this phone.'}</Text>
      </View>
      {isSent ? (
        <>
          <Input
            autoComplete="sms-otp"
            autoFocus
            keyboardType="number-pad"
            label="Code"
            maxLength={OTP_LENGTH}
            onChangeText={(text) => setCode(text.replace(/\D/g, ''))}
            value={code}
          />
          {__DEV__ && <Text size="caption" tone="success">On a test server the code is 123456.</Text>}
        </>
      ) : (
        <Input
          autoComplete="tel"
          keyboardType="phone-pad"
          label="Phone number"
          maxLength={16}
          onChangeText={setPhone}
          value={phone}
        />
      )}
      {error !== '' && <Text tone="danger">{error}</Text>}
      {isSent ? (
        <>
          <Button disabled={busy || code.length < OTP_LENGTH} label="Log in" onPress={check} />
          <Link disabled={wait > 0 || busy} label={wait ? `Send again in ${wait} s` : 'Send again'} onPress={send} />
          <Link label="Change the number" onPress={() => setIsSent(false)} />
        </>
      ) : (
        <>
          <Button disabled={busy || !phone} label="Send code" onPress={send} />
          <Link label="Not a restaurant? Change business type" onPress={onChangeType} />
        </>
      )}
    </Page>
  )
}

const styles = StyleSheet.create({
  photo: { borderRadius: 22, height: 220, width: '100%' },
  intro: { gap: spacing.xs, paddingTop: spacing.sm },
})
