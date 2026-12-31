import { callModes, type Features, type OnlineMode } from '@contracts/healthcare'
import { env } from '@/config/env'
import { getAppSetting } from '@/core/settings/app-settings'

/** The keys of Agora, from the developer panel. Undefined: no online consultations. */
export async function agoraKeys() {
  const [appId, certificate] = await Promise.all([getAppSetting('AGORA_APP_ID'), getAppSetting('AGORA_APP_CERTIFICATE')])
  return appId && certificate ? { appId, certificate } : undefined
}

/** Off unless somebody switched it on in the developer panel, after the compliance is signed off. */
export const recordsAreOn = async () => (await getAppSetting('HEALTHCARE_RECORDS_ENABLED'))?.toLowerCase() === 'true'

/** The messages of a chat are medical data too, so they need the same sign-off, and the key that encrypts them. */
export const chatIsOn = async () => Boolean(env.ENCRYPTION_KEY) && (await recordsAreOn())

/** The kinds of online consultation that can be booked now. */
export async function onlineModesNow(): Promise<OnlineMode[]> {
  const [keys, chat] = await Promise.all([agoraKeys(), chatIsOn()])
  return [...(keys ? callModes : []), ...(chat ? (['chat'] as const) : [])]
}

/** The kinds that customers see. Calls show before the keys are saved too: the app then says that they start soon, and nobody can book one. */
export const onlineModesShown = async (): Promise<OnlineMode[]> => [...callModes, ...((await chatIsOn()) ? (['chat'] as const) : [])]

export async function getFeatures(): Promise<Features> {
  const [keys, records, chat] = await Promise.all([agoraKeys(), recordsAreOn(), chatIsOn()])
  return { onlineConsultation: keys !== undefined, records, chat }
}
