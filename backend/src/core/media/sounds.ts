import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import {
  BUILT_IN_SOUND,
  landingSoundSchema,
  orderSoundSchema,
  type LandingSound,
  type LandingSoundState,
  type OrderSound,
  type OrderSoundList,
} from '@contracts/sounds'
import { ApiError } from '../../utils/ApiError'
import { recordAudit } from '../audit/audit'
import { getAppSettings, saveAppSettings } from '../settings/app-settings'
import { saveFile } from './files'

/**
 * The sound that rings for a new order. A developer chooses it in the developer panel.
 *
 * The added sounds and the chosen one are two rows of app_settings, and the files are kept like photos, under
 * /files/public/sounds. The built-in sound is inside the apps, so it has no file here.
 */

const LIST = 'ORDER_SOUNDS'
const ACTIVE = 'ORDER_SOUND_ACTIVE'
const MAX_SOUNDS = 20
export const SOUND_MAX_MB = 1

const builtIn: OrderSound = { id: BUILT_IN_SOUND, name: 'Infinity (default)', path: null }

const startsWith = (bytes: Uint8Array, text: string, at = 0) =>
  [...text].every((letter, i) => bytes[at + i] === letter.charCodeAt(0))

/** An MP3 without tags starts with a frame header: eleven set bits, then "layer III" and sensible values. */
const isMp3Frame = ([first = 0, second = 0, third = 0]: Uint8Array) =>
  first === 0xff &&
  (second & 0xe0) === 0xe0 &&
  (second & 0x18) !== 0x08 &&
  (second & 0x06) === 0x02 &&
  (third & 0xf0) !== 0xf0 &&
  (third & 0x0c) !== 0x0c

const mp4Brands = ['M4A ', 'M4B ', 'mp41', 'mp42', 'isom', 'iso2', 'iso4', 'iso5', 'iso6', 'dash', '3gp4', '3gp5']

/** What the file really is, told by its first bytes. Null when it is not a sound we take. */
export function audioType(bytes: Uint8Array) {
  if (startsWith(bytes, 'ID3') || isMp3Frame(bytes)) return '.mp3'
  if (startsWith(bytes, 'RIFF') && startsWith(bytes, 'WAVE', 8)) return '.wav'
  if (startsWith(bytes, 'OggS')) return '.ogg'
  if (startsWith(bytes, 'ftyp', 4) && mp4Brands.some((brand) => startsWith(bytes, brand, 8))) return '.m4a'
  return null
}

/** A saved value that cannot be read counts as nothing saved, so an order still rings. */
function readList(value: string | undefined): OrderSound[] {
  try {
    return z.array(orderSoundSchema).parse(JSON.parse(value ?? '[]'))
  } catch {
    return []
  }
}

export async function listSounds(): Promise<OrderSoundList> {
  const { keys } = await getAppSettings()
  const sounds = [builtIn, ...readList(keys[LIST]?.value)]
  const chosen = keys[ACTIVE]?.value
  return { activeId: sounds.some((sound) => sound.id === chosen) ? chosen! : BUILT_IN_SOUND, sounds }
}

/** The one that rings now. Saved sounds need ENCRYPTION_KEY to be read; without it the built-in one rings. */
export async function activeSound(): Promise<OrderSound> {
  try {
    const { activeId, sounds } = await listSounds()
    return sounds.find((sound) => sound.id === activeId) ?? builtIn
  } catch (error) {
    // Saved with another ENCRYPTION_KEY. The developer panel says so; the apps still have to ring.
    if (error instanceof ApiError) return builtIn
    throw error
  }
}

const save = (sounds: OrderSound[], activeId: string, staffId: string) =>
  saveAppSettings(
    {
      [LIST]: sounds.length > 1 ? JSON.stringify(sounds.filter((sound) => sound.id !== BUILT_IN_SOUND)) : '',
      [ACTIVE]: activeId === BUILT_IN_SOUND ? '' : activeId,
    },
    staffId
  )

type SoundFile = { buffer: Uint8Array; originalname: string }

/** The ending of a file that really is the sound its name says. */
function soundType(file: SoundFile) {
  const type = audioType(file.buffer)
  if (!type || !file.originalname.toLowerCase().endsWith(type)) {
    throw ApiError.validation({ file: 'This file is not the sound its name says. Use MP3, WAV, OGG or M4A.' })
  }
  return type
}

export async function addSound(file: SoundFile, name: string, staffId: string) {
  const type = soundType(file)
  const { activeId, sounds } = await listSounds()
  if (sounds.length > MAX_SOUNDS) {
    throw ApiError.conflict(`Keep at most ${MAX_SOUNDS} sounds. Delete one first.`, 'TOO_MANY_SOUNDS')
  }
  const sound = { id: randomUUID(), name, path: await saveFile('sounds', file.buffer, type) }
  await save([...sounds, sound], activeId, staffId)
  await recordAudit(staffId, 'order-sounds.add', 'app_settings', sound.id, { name })
  return listSounds()
}

export async function chooseSound(id: string, staffId: string) {
  const { sounds } = await listSounds()
  if (!sounds.some((sound) => sound.id === id)) throw ApiError.notFound('Sound')
  await save(sounds, id, staffId)
  await recordAudit(staffId, 'order-sounds.activate', 'app_settings', id)
  return listSounds()
}

/** The file stays on disk: a phone may still hold its address, and the same file may be listed twice. */
export async function removeSound(id: string, staffId: string) {
  if (id === BUILT_IN_SOUND) throw ApiError.conflict('The built-in sound cannot be deleted.', 'BUILT_IN_SOUND')
  const { activeId, sounds } = await listSounds()
  const removed = sounds.find((sound) => sound.id === id)
  if (!removed) throw ApiError.notFound('Sound')
  await save(
    sounds.filter((sound) => sound.id !== id),
    activeId === id ? BUILT_IN_SOUND : activeId,
    staffId
  )
  await recordAudit(staffId, 'order-sounds.delete', 'app_settings', id, { name: removed.name })
  return listSounds()
}

/* The website's sound is one row of app_settings. */
const LANDING = 'LANDING_SOUND'
export const LANDING_SOUND_MAX_MB = 5

export async function landingSound(): Promise<LandingSoundState> {
  const { keys } = await getAppSettings()
  try {
    return { sound: landingSoundSchema.parse(JSON.parse(keys[LANDING]?.value ?? 'null')) }
  } catch {
    return { sound: null }
  }
}

/** What the website plays now. Null when it is off, or when the saved keys cannot be read. */
export async function playingSound() {
  try {
    const { sound } = await landingSound()
    return { path: sound?.isOn ? sound.path : null }
  } catch (error) {
    if (error instanceof ApiError) return { path: null }
    throw error
  }
}

const saveLanding = (sound: LandingSound | null, staffId: string) =>
  saveAppSettings({ [LANDING]: sound ? JSON.stringify(sound) : '' }, staffId)

/** Takes the place of the sound there was, and plays at once. */
export async function setLandingSound(file: SoundFile, name: string, staffId: string): Promise<LandingSoundState> {
  const sound = { name, path: await saveFile('sounds', file.buffer, soundType(file)), isOn: true }
  await saveLanding(sound, staffId)
  await recordAudit(staffId, 'landing-sound.add', 'app_settings', undefined, { name })
  return { sound }
}

export async function switchLandingSound(isOn: boolean, staffId: string): Promise<LandingSoundState> {
  const { sound } = await landingSound()
  if (!sound) throw ApiError.notFound('Sound')
  await saveLanding({ ...sound, isOn }, staffId)
  await recordAudit(staffId, 'landing-sound.switch', 'app_settings', undefined, { isOn })
  return { sound: { ...sound, isOn } }
}

/** The file stays on disk, as for the order sounds. */
export async function removeLandingSound(staffId: string): Promise<LandingSoundState> {
  await saveLanding(null, staffId)
  await recordAudit(staffId, 'landing-sound.delete', 'app_settings')
  return { sound: null }
}

/** Mounted at /api/v1/sounds. The apps and the website ask before anyone has signed in, so there is no login. */
export const soundRoutes = Router()
  .get('/order', async (_req, res) => {
    res.json({ success: true, data: await activeSound() })
  })
  .get('/landing', async (_req, res) => {
    res.set('Cache-Control', 'no-store')
    res.json({ success: true, data: await playingSound() })
  })
