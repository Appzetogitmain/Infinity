import { useState } from 'react'
import { Image, Pressable, StyleSheet, View } from 'react-native'
import { ImagePlus, X } from 'lucide-react-native'
import { photoUrl } from '../../api'
import { choosePhoto, uploadPhoto } from '../../photo'
import { colors } from '../../theme'
import { Button, Text } from '../../ui'
import { reasonOf } from './parts'

/** As many as the contract of a salon takes. */
export const MAX_PHOTOS = 10

/** The photos of one form. Each is uploaded when it is chosen, and kept with the form when it is saved. */
export function usePhotos(first: readonly string[], max = 1) {
  const [list, setList] = useState(() => first.filter(Boolean))
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const add = async () => {
    setProblem('')
    setBusy(true)
    try {
      const photo = await choosePhoto()
      if (photo) {
        const path = await uploadPhoto('/beauty/partner/photos', photo)
        // With room for one photo, the new one takes its place.
        setList((now) => (max === 1 ? [path] : now.includes(path) ? now : [...now, path].slice(0, max)))
      }
    } catch (e) {
      setProblem(reasonOf(e))
    }
    setBusy(false)
  }
  const remove = (path: string) => setList((now) => now.filter((one) => one !== path))
  return { add, busy, list, max, problem, remove }
}

/** Shows the photos of `usePhotos`, with buttons to add and remove them. */
export function Photos({ label, photos, error }: { label: string; photos: ReturnType<typeof usePhotos>; error?: string | undefined }) {
  const { add, busy, list, max, problem, remove } = photos
  return (
    <View style={styles.field}>
      <Text>{label}</Text>
      {list.length > 0 && (
        <View style={styles.list}>
          {list.map((path, i) => (
            <View key={path}>
              <Image accessibilityLabel={`Photo ${i + 1}`} source={{ uri: photoUrl(path) }} style={styles.photo} />
              <Pressable accessibilityLabel={`Remove photo ${i + 1}`} accessibilityRole="button" hitSlop={8} onPress={() => remove(path)} style={styles.remove}>
                <X color={colors.danger} size={14} />
              </Pressable>
            </View>
          ))}
        </View>
      )}
      {(max === 1 || list.length < max) && (
        <Button busy={busy} icon={ImagePlus} label={max === 1 && list.length ? 'Change photo' : 'Add a photo'} onPress={() => void add()} tone="soft" />
      )}
      {max > 1 && <Text size="caption" tone="muted">Up to {max}. The first one is shown in the list of salons.</Text>}
      {problem || error ? <Text size="caption" tone="danger">{problem || error}</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  list: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  photo: { backgroundColor: colors.surfaceLight, borderRadius: 14, height: 84, width: 84 },
  remove: { alignItems: 'center', backgroundColor: colors.dangerSoft, borderRadius: 13, height: 26, justifyContent: 'center', position: 'absolute', right: -6, top: -6, width: 26 },
})
