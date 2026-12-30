import type { Features } from '@contracts/healthcare'
import { getAppSetting } from '@/core/settings/app-settings'

/** The keys of Agora, from the developer panel. Undefined: no online consultations. */
export async function agoraKeys() {
  const [appId, certificate] = await Promise.all([getAppSetting('AGORA_APP_ID'), getAppSetting('AGORA_APP_CERTIFICATE')])
  return appId && certificate ? { appId, certificate } : undefined
}

/** Off unless somebody switched it on in the developer panel, after the compliance is signed off. */
export const recordsAreOn = async () => (await getAppSetting('HEALTHCARE_RECORDS_ENABLED'))?.toLowerCase() === 'true'

export async function getFeatures(): Promise<Features> {
  const [keys, records] = await Promise.all([agoraKeys(), recordsAreOn()])
  return { onlineConsultation: keys !== undefined, records }
}
