import { useEffect, useState, type FormEvent } from 'react'
import { verifyOtpSchema, requestOtpSchema } from '@shared/contracts/accounts'
import { ApiRequestError } from '@shared/contracts/http'
import { ActionError, box, button, Field, useAction } from '../admin/look'
import { builtInLogo, useLogo } from '../shell/brand'
import { sendCode, signIn } from './session'

/** Sign-in with a phone number and the code from the SMS, as in the Vendor app. */
export function VendorLoginPage() {
  const { run, busy, error } = useAction()
  const logo = useLogo('partnerLogoUrl')
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [problem, setProblem] = useState<string>()
  const [isSent, setIsSent] = useState(false)
  const [wait, setWait] = useState(0)

  useEffect(() => {
    if (!wait) return
    const timer = setTimeout(() => setWait(wait - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])

  const ask = () => {
    const input = requestOtpSchema.safeParse({ phone })
    if (!input.success) return setProblem(input.error.issues[0]?.message)
    setProblem(undefined)
    void run(async () => {
      try {
        const { resendAfterSeconds } = await sendCode(input.data.phone)
        setWait(resendAfterSeconds)
      } catch (reason) {
        // A code that was sent a moment ago still works.
        if (!(reason instanceof ApiRequestError && reason.code === 'OTP_COOLDOWN')) throw reason
      }
      setIsSent(true)
    })
  }
  const enter = () => {
    const input = verifyOtpSchema.safeParse({ phone, code })
    if (!input.success) return setProblem(input.error.issues[0]?.message)
    setProblem(undefined)
    void run(() => signIn(input.data.phone, input.data.code))
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (isSent) enter()
    else ask()
  }

  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 p-4 text-slate-900">
      <form onSubmit={submit} noValidate className="w-full max-w-sm space-y-5 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div>
          <img src={logo || builtInLogo} alt="" className="mb-3 size-14 object-contain" />
          <p className="text-sm font-semibold text-blue-600">Infinity Vendor</p>
          <h1 className="mt-1 text-2xl font-bold">{isSent ? 'Enter the code' : 'Log in or sign up'}</h1>
          <p className="mt-1 text-sm text-slate-500">{isSent ? `We sent 6 digits to ${phone}.` : 'Use the phone number of your business, the same as in the Vendor app.'}</p>
        </div>
        {isSent ? (
          <Field label="Code">
            <input key="code" autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className={box} />
          </Field>
        ) : (
          <Field label="Phone number">
            <input key="phone" autoFocus type="tel" autoComplete="tel" maxLength={16} value={phone} onChange={(e) => setPhone(e.target.value)} className={box} />
          </Field>
        )}
        <ActionError error={problem ?? error} />
        <button type="submit" disabled={busy} className={`${button} w-full`}>
          {busy ? 'Please wait…' : isSent ? 'Log in' : 'Send the code'}
        </button>
        {isSent && (
          <div className="flex justify-between text-sm">
            <button type="button" onClick={() => { setIsSent(false); setCode('') }} className="text-slate-600 underline">
              Change the number
            </button>
            <button type="button" disabled={wait > 0 || busy} onClick={ask} className="text-slate-600 underline disabled:no-underline disabled:opacity-60">
              {wait ? `Send again in ${wait} s` : 'Send again'}
            </button>
          </div>
        )}
      </form>
    </main>
  )
}
