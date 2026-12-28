import { createSign } from 'node:crypto'
import { db } from '../../config/database'
import { logger } from '../../config/logger'
import { getAppSettings } from '../settings/app-settings'

/**
 * Push messages through Firebase. In the Vendor and Captain apps the phone shows a request over other apps and rings,
 * also when the app is closed. The Customer app gets ordinary notifications (`pushNotice`). Nothing is sent until the Firebase service account is saved in the developer
 * panel. A push is extra: it never fails or delays the order that caused it.
 */

/** A new order or ride, as the card on the phone shows it. */
export type PushRequest = {
  /** The order id. A later `pushClosed` with it takes the card away. */
  key: string
  title: string
  amountPaise: number
  line1: string
  line2: string
  /** What the Accept button of the card calls. */
  accept: { path: string; body?: Record<string, string> }
  /** How long the card stays. */
  seconds?: number
}

const CARD_SECONDS = 60
const TIMEOUT_MS = 10_000
const TOKEN_URL = 'https://oauth2.googleapis.com/token'

type ServiceAccount = { project_id: string; client_email: string; private_key: string }

async function serviceAccount() {
  const value = (await getAppSettings()).keys.FIREBASE_SERVICE_ACCOUNT?.value
  if (!value) return null
  const account = JSON.parse(value) as Partial<ServiceAccount>
  return account.project_id && account.client_email && account.private_key ? (account as ServiceAccount) : null
}

let cached: { email: string; token: string; until: number } | undefined

/** Google gives a token for an hour to whoever can sign with the key of the service account. */
async function accessToken({ client_email, private_key }: ServiceAccount) {
  const now = Math.floor(Date.now() / 1000)
  if (cached?.email === client_email && cached.until > now + 60) return cached.token
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const scope = 'https://www.googleapis.com/auth/firebase.messaging'
  const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: client_email, scope, aud: TOKEN_URL, iat: now, exp: now + 3600 })}`
  const signature = createSign('RSA-SHA256').update(unsigned).sign(private_key, 'base64url')
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!response.ok) throw new Error(`Google refused the service account (${response.status})`)
  const { access_token, expires_in } = (await response.json()) as { access_token: string; expires_in: number }
  cached = { email: client_email, token: access_token, until: now + expires_in }
  return access_token
}

/** Sends the data to every phone these accounts are signed in on. */
async function deliver(account: ServiceAccount, accountIds: string[], message: { data: Record<string, string>; [part: string]: unknown }, seconds: number) {
  if (!accountIds.length) return
  const devices = await db.pushDevice.findMany({
    where: { session: { accountId: { in: accountIds }, expiresAt: { gt: new Date() }, account: { isActive: true } } },
    select: { token: true },
  })
  if (!devices.length) return
  const authorization = `Bearer ${await accessToken(account)}`
  await Promise.all(
    devices.map(async ({ token }) => {
      const response = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
        method: 'POST',
        headers: { Authorization: authorization, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: { token, android: { priority: 'HIGH', ttl: `${seconds}s` }, ...message } }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      // The app was removed from that phone.
      if (response.status === 404) await db.pushDevice.deleteMany({ where: { token } })
      else if (!response.ok) logger.warn({ status: response.status }, 'A push was not sent')
    })
  )
}

const failed = (error: unknown) => logger.warn({ error: error instanceof Error ? error.message : error }, 'Push failed')

const rupees = (paise: number) => `₹${(paise / 100).toFixed(paise % 100 ? 2 : 0)}`

/** `build` runs only when Firebase is set up. Never throws: call it without waiting. */
export async function pushRequest(build: () => Promise<{ to: string[]; request: PushRequest } | null>) {
  try {
    const account = await serviceAccount()
    if (!account) return
    const built = await build()
    if (!built) return
    const { key, title, amountPaise, line1, line2, accept, seconds = CARD_SECONDS } = built.request
    const data = {
      type: 'request',
      key,
      title,
      amount: rupees(amountPaise),
      line1,
      line2,
      acceptPath: accept.path,
      acceptBody: JSON.stringify(accept.body ?? {}),
      seconds: String(seconds),
    }
    // Data only: the app's own code then draws the card, also while it is closed.
    await deliver(account, built.to, { data }, seconds)
  } catch (error) {
    failed(error)
  }
}

/** The request was taken, answered or cancelled: its card leaves these phones. Never throws. */
export async function pushClosed(key: string, to: () => Promise<string[]>) {
  try {
    const account = await serviceAccount()
    if (account) await deliver(account, await to(), { data: { type: 'closed', key } }, CARD_SECONDS)
  } catch (error) {
    failed(error)
  }
}

/** An ordinary notification, such as "A place opened". */
export type Notice = {
  /** A newer notice with the same key takes the place of the older one on the phone. */
  key: string
  title: string
  body: string
}
const NOTICE_SECONDS = 3600

/** Shows a notification on the phones of these accounts. Never throws: call it without waiting. */
export async function pushNotice(to: string[], { key, title, body }: Notice) {
  try {
    const account = await serviceAccount()
    // With "notification" Android draws it by itself while the app is closed.
    if (account) await deliver(account, to, { data: { type: 'notice', key }, notification: { title, body } }, NOTICE_SECONDS)
  } catch (error) {
    failed(error)
  }
}

/** Remembers the phone of this sign-in. A phone that changes its account moves with its address. */
export async function savePushDevice(sessionTokenHash: string, token: string) {
  const { id: sessionId } = await db.accountSession.findUniqueOrThrow({ where: { tokenHash: sessionTokenHash } })
  await db.pushDevice.upsert({ where: { token }, create: { token, sessionId }, update: { sessionId } })
}
