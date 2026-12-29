import { db } from '../../config/database'
import { env } from '../../config/env'
import { ApiError } from '../../utils/ApiError'
import { open, seal } from './secret-box'

function encryptionKey() {
  if (!env.ENCRYPTION_KEY) {
    throw new ApiError(503, 'Set ENCRYPTION_KEY in backend/.env first.', 'NO_ENCRYPTION_KEY')
  }
  return env.ENCRYPTION_KEY
}

export async function getAppSettings() {
  const rows = await db.appSetting.findMany()
  if (!env.ENCRYPTION_KEY) return { canSave: false, keys: {} }
  const keys: Record<string, { value: string }> = {}
  for (const row of rows) {
    try {
      keys[row.key] = { value: open(row.value, env.ENCRYPTION_KEY) }
    } catch {
      // Saved with a different ENCRYPTION_KEY: better to stop than to show it as empty.
      throw new ApiError(
        500,
        'Saved keys cannot be read. ENCRYPTION_KEY is not the one they were saved with.',
        'WRONG_ENCRYPTION_KEY'
      )
    }
  }
  return { canSave: true, keys }
}

/** One saved value, or undefined. It reads only its own row, so trouble with another setting does not reach it. */
export async function getAppSetting(name: string) {
  const row = await db.appSetting.findUnique({ where: { key: name } })
  return row ? open(row.value, encryptionKey()) : undefined
}

/** An empty value removes the key. */
export async function saveAppSettings(changes: Record<string, string>, userId: string) {
  const key = encryptionKey()
  await db.$transaction(
    Object.entries(changes).map(([name, value]) =>
      value === ''
        ? db.appSetting.deleteMany({ where: { key: name } })
        : db.appSetting.upsert({
            where: { key: name },
            create: { key: name, value: seal(value, key), updatedBy: userId },
            update: { value: seal(value, key), updatedBy: userId },
          })
    )
  )
}
