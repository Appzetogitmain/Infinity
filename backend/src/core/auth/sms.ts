import { phoneSchema } from '@contracts/accounts'
import { env, isProduction } from '../../config/env'
import { logger } from '../../config/logger'
import { ApiError } from '../../utils/ApiError'
import { getAppSettings } from '../settings/app-settings'

const URL_SMS_INDIA_HUB = 'http://cloud.smsindiahub.in/vendorsms/pushsms.aspx'
const APP_NAME = 'Infinity'

/**
 * Puts the code into the DLT-approved text. The last ##var## is the code and any earlier one
 * is the app name. ##otp## and ##app## also work.
 */
export function renderTemplate(template: string, code: string) {
  const text = template.replace(/##otp##/gi, code).replace(/##app##/gi, APP_NAME)
  const total = text.match(/##var##/gi)?.length ?? 0
  let index = 0
  return text.replace(/##var##/gi, () => (++index === total ? code : APP_NAME))
}

type Gateway = { apiKey: string; senderId: string; templateId: string; template: string }

/** The gateway from the developer panel, or undefined while it is not set up. */
export async function smsGateway(): Promise<Gateway | undefined> {
  const { keys } = await getAppSettings()
  const get = (name: string) => keys[name]?.value.trim() ?? ''
  const provider = get('SMS_PROVIDER') || 'smsindiahub'
  if (provider !== 'smsindiahub') {
    logger.warn({ provider }, 'Only SMS India Hub is supported for login codes')
    return undefined
  }
  const gateway = {
    apiKey: get('SMS_INDIA_HUB_API_KEY'),
    senderId: get('SMS_INDIA_HUB_SENDER_ID'),
    templateId: get('SMS_INDIA_HUB_DLT_TEMPLATE_ID'),
    template: get('SMS_INDIA_HUB_OTP_TEMPLATE'),
  }
  const isComplete = gateway.apiKey && gateway.senderId && gateway.templateId && /##(var|otp)##/i.test(gateway.template)
  return isComplete ? gateway : undefined
}

/** Never logs the key, the code or the full phone number. */
export async function sendCode(gateway: Gateway, phone: string, code: string) {
  const url = new URL(URL_SMS_INDIA_HUB)
  url.search = new URLSearchParams({
    APIKey: gateway.apiKey,
    msisdn: `91${phone}`,
    sid: gateway.senderId,
    msg: renderTemplate(gateway.template, code),
    fl: '0',
    dlttemplateid: gateway.templateId,
  }).toString()

  let answer = ''
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) })
    answer = response.ok ? await response.text() : `HTTP ${response.status}`
  } catch {
    answer = 'no answer'
  }
  let accepted = false
  let errorCode: unknown
  try {
    errorCode = (JSON.parse(answer) as { ErrorCode?: unknown }).ErrorCode
    accepted = String(errorCode) === '000'
  } catch {
    accepted = /success/i.test(answer) && !/fail|error|invalid/i.test(answer)
  }
  if (!accepted) {
    logger.error({ phone: `***${phone.slice(-4)}`, errorCode }, 'The SMS gateway did not accept a login code')
    throw smsUnavailable()
  }
}

export const smsUnavailable = () =>
  new ApiError(503, 'The code could not be sent. Please try again later.', 'SMS_UNAVAILABLE')

/** The code that logs in without an SMS: for test phones, and on a PC without a gateway. */
export const FIXED_CODE = '123456'
/** Without a gateway every phone may use the fixed code, but never in production. */
export const canSkipSms = !isProduction

/**
 * "Default OTP" in the developer panel: no SMS is sent and every phone logs in with the fixed code.
 * It works on the live server too, so while it is on anyone can open any customer, partner or driver account.
 */
export async function isDefaultOtpOn() {
  const { keys } = await getAppSettings()
  return keys.USE_DEFAULT_OTP?.value === 'true'
}

/** The team's test phones on a developer's PC: customer, driver and vendor. */
const DEFAULT_TEST_PHONES = ['9999900001', '9999900002', '9999900003']
const testPhones = env.TEST_PHONES ?? (isProduction ? [] : DEFAULT_TEST_PHONES)

/**
 * True for the phones in TEST_PHONES, and for those listed under Test phones in the developer panel
 * while that is switched on.
 * It works on the live server too, so anyone who knows such a number can open its account.
 */
export async function isTestPhone(phone: string) {
  if (testPhones.includes(phone)) return true
  const { keys } = await getAppSettings()
  if (keys.USE_DEFAULT_TEST_PHONE?.value !== 'true') return false
  return [keys.DEFAULT_TEST_PHONE, keys.DEFAULT_TEST_PHONES]
    .flatMap((setting) => setting?.value.split(',') ?? [])
    .some((listed) => phoneSchema.safeParse(listed).data === phone)
}
