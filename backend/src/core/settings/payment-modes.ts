import { Router } from 'express'
import { type PaymentMode, type PaymentModes, paymentModesChangeSchema, paymentModesSchema } from '@contracts/payment-modes'
import { ApiError } from '../../utils/ApiError'
import { parse } from '../../utils/parse'
import { recordAudit } from '../audit/audit'
import { staffOf } from '../auth/auth.routes'
import { getAppSetting, saveAppSettings } from './app-settings'

const row = 'PAYMENT_MODES'

/** Every way is on until an admin switches one off. */
export async function getPaymentModes() {
  return paymentModesSchema.parse(JSON.parse((await getAppSetting(row)) ?? '{}'))
}

const names: Record<PaymentMode, string> = { online: 'Online payment', cash: 'Cash', wallet: 'Wallet' }

const off = (name: string) => ApiError.conflict(`${name} is not available now. Choose another way to pay.`, 'PAYMENT_MODE_OFF')

export async function assertPaymentMode(mode: PaymentMode) {
  if (!(await getPaymentModes())[mode]) throw off(names[mode])
}

/** A checkout that offers cash or "online", where online is paid in the app: by Razorpay or from the wallet. */
export const isChoiceOn = (modes: PaymentModes, choice: 'cash' | 'online') => (choice === 'cash' ? modes.cash : modes.online || modes.wallet)

/** Every place that takes an order or a booking calls this with the way the customer chose. */
export async function assertPaymentChoice(choice: 'cash' | 'online') {
  if (!isChoiceOn(await getPaymentModes(), choice)) throw off(choice === 'cash' ? names.cash : names.online)
}

/** Public: the apps ask which ways to offer. */
export const paymentModesRoutes = Router().get('/', async (_req, res) => {
  res.json({ success: true, data: await getPaymentModes() })
})

export const adminPaymentModesRoutes = Router()
  .get('/', async (_req, res) => {
    res.json({ success: true, data: await getPaymentModes() })
  })
  .put('/', async (req, res) => {
    const data = parse(paymentModesChangeSchema, req.body)
    await saveAppSettings({ [row]: JSON.stringify(data) }, staffOf(res).id)
    await recordAudit(staffOf(res).id, 'payment-modes.update', 'app_settings', row, data)
    res.json({ success: true, data })
  })
