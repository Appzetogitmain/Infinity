import { useState, type FormEvent } from 'react'
import { loginSchema } from '@shared/contracts/admin'
import type { Session } from './session'

/** The form state both sign-in pages share. The routes move on once signed in. */
export function useSignIn(session: Session) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const input = loginSchema.safeParse({ email, password })
    if (!input.success) return setError(input.error.issues[0]?.message)

    setBusy(true)
    setError(undefined)
    try {
      await session.login(input.data)
    } catch (reason) {
      setError((reason as Error).message)
      setBusy(false)
    }
  }

  return { email, setEmail, password, setPassword, error, busy, submit }
}
