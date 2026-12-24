/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { Alert, Image, Pressable, StyleSheet, View } from 'react-native'
import { launchCamera, launchImageLibrary } from 'react-native-image-picker'
import { Icon, Label, color } from './ui'

/** Large enough to read a document, small enough to send on a slow connection. */
const options = { maxHeight: 1600, maxWidth: 1600, mediaType: 'photo', quality: 0.7 } as const

/** One document photo from the camera or the gallery. `uri` is the chosen photo. */
export function PhotoTile({
  label,
  uri,
  missing,
  onChange,
}: {
  label: string
  uri: string | undefined
  missing: boolean
  onChange: (uri: string) => void
}) {
  const pick = async (from: typeof launchCamera | typeof launchImageLibrary) => {
    try {
      const { assets, didCancel, errorCode } = await from(options)
      if (didCancel) return
      const photo = assets?.[0]?.uri
      if (photo) return onChange(photo)
      Alert.alert(
        errorCode === 'camera_unavailable' ? 'Camera not available' : 'Could not add the photo',
        'Please try again, or choose a photo from the gallery.'
      )
    } catch {
      Alert.alert('Could not add the photo', 'Please try again.')
    }
  }

  const ask = () =>
    Alert.alert(
      label,
      'Take a clear photo in good light. Nothing should be cut off.',
      [
        { style: 'cancel', text: 'Cancel' },
        { onPress: () => void pick(launchImageLibrary), text: 'Gallery' },
        { onPress: () => void pick(launchCamera), text: 'Camera' },
      ],
      { cancelable: true }
    )

  return (
    <Pressable
      accessibilityLabel={`${label}, ${uri ? 'added' : 'not added'}`}
      accessibilityRole="button"
      onPress={ask}
      style={({ pressed }) => [
        styles.tile,
        missing && styles.missing,
        uri !== undefined && styles.added,
        pressed && styles.pressed,
      ]}
    >
      {uri ? (
        <>
          <Image source={{ uri }} style={styles.photo} />
          <View style={styles.tick}>
            <Icon size={14} source={require('./images/check.png')} tint={color.white} />
          </View>
          <View style={styles.caption}>
            <Label style={styles.captionText}>{label}</Label>
          </View>
        </>
      ) : (
        <>
          <View style={styles.camera}>
            <Icon size={24} source={require('./images/camera.png')} tint={color.amber} />
          </View>
          <Label style={styles.label}>{label}</Label>
        </>
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderColor: '#D9C68C',
    borderRadius: 20,
    borderStyle: 'dashed',
    borderWidth: 1.6,
    flexBasis: '45%',
    flexGrow: 1,
    gap: 9,
    height: 128,
    justifyContent: 'center',
    overflow: 'hidden',
    paddingHorizontal: 8,
  },
  missing: { borderColor: color.error },
  added: { borderColor: color.success, borderStyle: 'solid' },
  pressed: { opacity: 0.7 },
  camera: {
    alignItems: 'center',
    backgroundColor: color.tint,
    borderRadius: 24,
    height: 48,
    justifyContent: 'center',
    width: 48,
  },
  label: { color: color.text, fontSize: 13.5, fontWeight: '700' },
  photo: { height: 'auto', inset: 0, position: 'absolute', width: 'auto' },
  tick: {
    alignItems: 'center',
    backgroundColor: color.success,
    borderColor: color.white,
    borderRadius: 13,
    borderWidth: 2,
    height: 26,
    justifyContent: 'center',
    position: 'absolute',
    right: 8,
    top: 8,
    width: 26,
  },
  caption: {
    backgroundColor: '#14130FB3',
    bottom: 0,
    left: 0,
    padding: 7,
    position: 'absolute',
    right: 0,
  },
  captionText: { color: color.white, fontSize: 12.5, fontWeight: '700', textAlign: 'center' },
})
