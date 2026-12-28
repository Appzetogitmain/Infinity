import { Alert } from 'react-native'
import { launchCamera, launchImageLibrary } from 'react-native-image-picker'

/** Choosing a file on a phone: a photo from the camera or the gallery. The browser's version is `pickFile.web.ts`. */

export type Picked = {
  name: string
  size: number
  type: string
  /** What goes into the form. */
  part: unknown
}

/** A PDF can be chosen only in a browser. */
export const canPickPdf = false

/** Large enough to read a document, small enough to send on a slow connection. */
const options = { maxHeight: 1600, maxWidth: 1600, mediaType: 'photo', quality: 0.7 } as const

export function pickFile(_accept: string, onPicked: (file: Picked) => void) {
  const pick = async (from: typeof launchCamera | typeof launchImageLibrary) => {
    try {
      const { assets, didCancel, errorCode } = await from(options)
      if (didCancel) return
      const photo = assets?.[0]
      if (!photo?.uri) {
        Alert.alert(errorCode === 'camera_unavailable' ? 'Camera not available' : 'Could not add the photo', 'Please try again, or choose a photo from the gallery.')
        return
      }
      const type = photo.type ?? 'image/jpeg'
      const name = photo.fileName ?? (type === 'image/png' ? 'photo.png' : 'photo.jpg')
      onPicked({ name, part: { name, type, uri: photo.uri }, size: photo.fileSize ?? 0, type })
    } catch {
      Alert.alert('Could not add the photo', 'Please try again.')
    }
  }
  Alert.alert(
    'Add a photo',
    'Take a clear photo in good light. Nothing should be cut off.',
    [
      { style: 'cancel', text: 'Cancel' },
      { onPress: () => void pick(launchImageLibrary), text: 'Gallery' },
      { onPress: () => void pick(launchCamera), text: 'Camera' },
    ],
    { cancelable: true }
  )
}
