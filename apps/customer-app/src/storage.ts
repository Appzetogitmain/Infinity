import { createAsyncStorage } from '@react-native-async-storage/async-storage'

/** Everything the app keeps on this phone. Logging out clears it. */
export const storage = createAsyncStorage('infinity')

/** What was saved under `key`, or undefined when nothing usable was. */
export async function readSaved<T>(key: string) {
  const saved = await storage.getItem(key).catch(() => null)
  return saved ? (JSON.parse(saved) as T) : undefined
}
