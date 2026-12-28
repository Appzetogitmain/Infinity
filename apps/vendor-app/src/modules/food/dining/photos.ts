import { Platform } from 'react-native'
import { launchImageLibrary } from 'react-native-image-picker'
import { z } from 'zod'
import { postForm } from '../more/upload'

/** What a form can carry: a file of the phone, or a file of the browser. */
type Photo = { uri: string; name: string; type: string } | File

const types: Record<string, string> = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }

/** Opens the gallery for at most `most` photos. Large ones are made smaller, so they also go out on a slow connection. */
export async function choosePhotos(most: number, say: (problem: string) => void, onChosen: (photos: Photo[]) => void) {
  try {
    const { assets, didCancel, errorCode } = await launchImageLibrary({ maxHeight: 1600, maxWidth: 1600, mediaType: 'photo', quality: 0.7, selectionLimit: most })
    if (didCancel) return
    if (errorCode || !assets?.length) return say('The gallery could not be opened. Please try again.')
    const photos: Photo[] = []
    for (const { uri, type = 'image/jpeg' } of assets) {
      const ending = types[type]
      if (!uri || !ending) continue
      // The server looks at the name and the type, and both must fit together.
      const name = `photo${ending}`
      photos.push(Platform.OS === 'web' ? new File([await (await fetch(uri)).blob()], name, { type }) : { name, type, uri })
    }
    if (photos.length < assets.length) say('Only JPG, PNG and WebP photos can be used.')
    if (photos.length) onChosen(photos)
  } catch {
    say('The photo could not be read. Please try again.')
  }
}

const sentSchema = z.object({ path: z.string() })
/** Sends one photo and gives the path to save. */
export async function sendPhoto(shopId: string, photo: Photo) {
  const form = new FormData()
  form.append('file', photo as Blob)
  return (await postForm(`/food/partner/restaurants/${shopId}/dining/photos`, sentSchema, form)).path
}
