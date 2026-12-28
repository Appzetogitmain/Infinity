import { Platform } from 'react-native'
import { uploadedFileSchema } from '@shared/contracts/files'
import { launchImageLibrary } from 'react-native-image-picker'
import { apiForm } from './api'

/** The kinds of photo the server keeps, and the ending of each. */
const endings: Record<string, string> = { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
type Chosen = { uri: string; type: string }

/** Opens the gallery, or the file chooser in a browser. Undefined when the person closes it. */
export async function choosePhoto(): Promise<Chosen | undefined> {
  // Made smaller on the phone: large enough for a full screen, quick to send on a slow connection.
  const { assets, didCancel, errorCode } = await launchImageLibrary({ maxHeight: 1600, maxWidth: 1600, mediaType: 'photo', quality: 0.8, selectionLimit: 1 })
  if (didCancel) return undefined
  const asset = assets?.[0]
  if (errorCode || !asset?.uri) throw new Error('Could not open the photo. Please try another one.')
  // A browser gives the photo itself as "data:image/png;base64,…", without a type.
  return { type: asset.type ?? /^data:([^;,]+)/.exec(asset.uri)?.[1] ?? 'image/jpeg', uri: asset.uri }
}

/** Sends a photo to the server and returns the path to save. */
export async function uploadPhoto(path: string, { uri, type }: Chosen) {
  const ending = endings[type]
  if (!ending) throw new Error('Choose a JPG, PNG or WebP photo.')
  const name = `photo.${ending}`
  const mime = ending === 'jpg' ? 'image/jpeg' : type
  const form = new FormData()
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob()
    ;(form as unknown as { append: (field: string, file: unknown, name: string) => void }).append('file', blob, name)
  } else {
    // React Native reads the file from the phone by its address.
    form.append('file', { name, type: mime, uri })
  }
  return (await apiForm(path, uploadedFileSchema, form)).path
}
