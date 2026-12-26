import { beforeEach, describe, expect, it, vi } from 'vitest'
import { recordAudit } from '../audit/audit'
import { getAppSettings, saveAppSettings } from '../settings/app-settings'
import { ApiError } from '../../utils/ApiError'
import {
  activeSound,
  addSound,
  audioType,
  chooseSound,
  landingSound,
  listSounds,
  playingSound,
  removeLandingSound,
  removeSound,
  setLandingSound,
  switchLandingSound,
} from './sounds'

vi.mock('../audit/audit', () => ({ recordAudit: vi.fn() }))
vi.mock('../settings/app-settings', () => ({ getAppSettings: vi.fn(), saveAppSettings: vi.fn() }))
vi.mock('./files', () => ({ saveFile: async (folder: string, _bytes: Uint8Array, extension: string) => `/files/public/${folder}/abc${extension}` }))

const stored: Record<string, string> = {}
beforeEach(() => {
  for (const name of Object.keys(stored)) delete stored[name]
  vi.mocked(recordAudit).mockClear()
  vi.mocked(getAppSettings).mockImplementation(async () => ({
    canSave: true,
    keys: Object.fromEntries(Object.entries(stored).map(([name, value]) => [name, { value }])),
  }))
  vi.mocked(saveAppSettings).mockImplementation(async (changes) => {
    for (const [name, value] of Object.entries(changes)) {
      if (value) stored[name] = value
      else delete stored[name]
    }
  })
})

const bytes = (text: string) => Buffer.from(text, 'latin1')
const wav = bytes('RIFF\0\0\0\0WAVEfmt ')
const file = (originalname: string, buffer: Buffer = wav) => ({ originalname, buffer })

describe('what a sound file really is', () => {
  it('reads the first bytes', () => {
    expect(audioType(wav)).toBe('.wav')
    expect(audioType(bytes('ID3\x04\0\0'))).toBe('.mp3')
    expect(audioType(Buffer.from([0xff, 0xfb, 0x90, 0x00]))).toBe('.mp3')
    expect(audioType(bytes('OggS\0\x02'))).toBe('.ogg')
    expect(audioType(bytes('\0\0\0\x20ftypM4A '))).toBe('.m4a')
  })

  it('refuses everything else', () => {
    for (const other of ['<html>', 'RIFF\0\0\0\0WEBP', '\0\0\0\x20ftypavif', '%PDF-1.7', '']) {
      expect(audioType(bytes(other))).toBeNull()
    }
    // A JPEG and an AAC stream also start with 0xFF.
    expect(audioType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBeNull()
    expect(audioType(Buffer.from([0xff, 0xf1, 0x50, 0x80]))).toBeNull()
  })
})

describe('order sounds', () => {
  it('rings the built-in sound until another is chosen', async () => {
    expect(await activeSound()).toEqual({ id: 'infinity', name: 'Infinity (default)', path: null })
    const added = await addSound(file('Bell.WAV'), 'Bell', 'dev')
    expect(added.activeId).toBe('infinity')
    const bell = added.sounds[1]!
    expect(bell).toMatchObject({ name: 'Bell', path: '/files/public/sounds/abc.wav' })

    await chooseSound(bell.id, 'dev')
    expect(await activeSound()).toEqual(bell)
    await chooseSound('infinity', 'dev')
    expect((await activeSound()).path).toBeNull()
    expect(recordAudit).toHaveBeenCalledTimes(3)
  })

  it('goes back to the built-in sound when the chosen one is deleted', async () => {
    const id = (await addSound(file('bell.wav'), 'Bell', 'dev')).sounds[1]!.id
    await chooseSound(id, 'dev')
    expect(await removeSound(id, 'dev')).toMatchObject({ activeId: 'infinity', sounds: [{ id: 'infinity' }] })
    expect(stored).toEqual({})
  })

  it('refuses a file that is not what its name says, an unknown id and deleting the built-in', async () => {
    await expect(addSound(file('bell.mp3'), 'Bell', 'dev')).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    await expect(addSound(file('bell.wav', bytes('<html>')), 'Bell', 'dev')).rejects.toMatchObject({ statusCode: 422 })
    await expect(chooseSound('nothing', 'dev')).rejects.toMatchObject({ statusCode: 404 })
    await expect(removeSound('infinity', 'dev')).rejects.toMatchObject({ code: 'BUILT_IN_SOUND' })
    expect(stored).toEqual({})
  })

  it('still answers when the saved settings cannot be read', async () => {
    // Without ENCRYPTION_KEY there are no keys at all.
    vi.mocked(getAppSettings).mockResolvedValue({ canSave: false, keys: {} })
    expect((await activeSound()).id).toBe('infinity')
    vi.mocked(getAppSettings).mockRejectedValue(new ApiError(500, 'Saved keys cannot be read.', 'WRONG_ENCRYPTION_KEY'))
    expect((await activeSound()).id).toBe('infinity')
    await expect(listSounds()).rejects.toMatchObject({ code: 'WRONG_ENCRYPTION_KEY' })
  })

  it('ignores a saved list that is broken', async () => {
    stored.ORDER_SOUNDS = 'not a list'
    stored.ORDER_SOUND_ACTIVE = 'gone'
    expect(await listSounds()).toMatchObject({ activeId: 'infinity', sounds: [{ id: 'infinity' }] })
  })
})

describe('website sound', () => {
  it('plays a new sound until it is switched off or removed', async () => {
    expect(await playingSound()).toEqual({ path: null })
    await setLandingSound(file('song.wav'), 'Song', 'dev')
    expect(await playingSound()).toEqual({ path: '/files/public/sounds/abc.wav' })
    await switchLandingSound(false, 'dev')
    expect(await playingSound()).toEqual({ path: null })
    expect((await landingSound()).sound).toMatchObject({ name: 'Song', isOn: false })
    await removeLandingSound('dev')
    expect(stored).toEqual({})
    await expect(switchLandingSound(true, 'dev')).rejects.toThrow()
  })

  it('refuses a file that is not a sound', async () => {
    await expect(setLandingSound(file('song.mp3', bytes('<html>')), 'Song', 'dev')).rejects.toThrow()
    expect(stored).toEqual({})
  })
})
