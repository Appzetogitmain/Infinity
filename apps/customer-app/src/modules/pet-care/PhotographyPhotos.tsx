import { useCallback, useState } from 'react'
import { FlatList, Modal, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ApiRequestError } from '@shared/contracts/http'
import { choosePhotosSchema, shootSchema } from '@shared/contracts/pet-care/photography'
import type { ShootDto } from '@shared/contracts/pet-care/photography'
import { api } from '../../api'
import type { User } from '../../auth'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { problemsOf, showDay } from './model'
import { Btn, Failed, Field, Footer, Header, Line, Loading, Notice, Press, Sheet, Words, icons, k, text } from './parts'
import { PrivatePhoto, count } from './PhotographyParts'
import { whyOf } from './why'

const useShoot = (id: string) => {
  const load = useCallback(() => api(`/pet-care/shoots/${id}`, shootSchema), [id])
  return useLoad(load)
}
const Waiting = ({ title, error, onRetry, onBack }: { title: string; error: string | undefined; onRetry: () => void; onBack: () => void }) => (
  <><Header onBack={onBack} title={title} />{error ? <Failed error={error} onRetry={onRetry} /> : <Loading />}</>
)

/** The previews. As many as the package has are chosen, or more at the price of an extra photo. */
export function ChoosePhotos({ id, user, onBack, onChanged }: { id: string; user: User; onBack: () => void; onChanged: () => Promise<unknown> }) {
  const { data: shoot, error, reload } = useShoot(id)
  if (!shoot) return <Waiting error={error} onBack={onBack} onRetry={() => void reload()} title="Your previews" />
  return <Previews onBack={onBack} onDone={() => Promise.all([reload(), onChanged()])} shoot={shoot} user={user} />
}

function Previews({ shoot, user, onBack, onDone }: { shoot: ShootDto; user: User; onBack: () => void; onDone: () => Promise<unknown> }) {
  const isOpen = shoot.stage === 'choosing'
  const [picked, setPicked] = useState<string[]>([])
  const [large, setLarge] = useState<string>()
  const [isAsking, setAsking] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const { photos: wanted, extraPhotoPaise, deliveryDays } = shoot.package
  const chosen = isOpen ? picked : shoot.photos.filter(({ isChosen }) => isChosen).map((photo) => photo.id)
  const extra = Math.max(0, picked.length - wanted)
  const missing = wanted - picked.length
  const toggle = (photoId: string) => setPicked((now) => (now.includes(photoId) ? now.filter((one) => one !== photoId) : [...now, photoId]))
  const send = async () => {
    const form = choosePhotosSchema.safeParse({ expectedExtraPaise: extra * extraPhotoPaise, note, photoIds: picked })
    if (!form.success) return setProblem(Object.values(problemsOf(form.error.issues)).join(' '))
    setBusy(true)
    setProblem('')
    try {
      await api(`/pet-care/shoots/${shoot.id}/choice`, shootSchema, { body: form.data, method: 'POST' })
      await onDone()
      onBack()
    } catch (e) {
      setProblem(whyOf(e))
      if (e instanceof ApiRequestError && e.status === 409) void onDone()
      setBusy(false)
    }
  }
  const pathOf = (photoId: string) => `/pet-care/shoots/${shoot.id}/photos/${photoId}/preview`
  return (
    <>
      <Header onBack={onBack} title="Your previews" />
      <FlatList
        ListEmptyComponent={<Notice body="They come here when the photographer has sent them." icon={icons.gallery} title="No previews yet" />}
        ListHeaderComponent={<Words style={styles.intro}>{isOpen ? `Tap a photo to see it large and choose it. ${count(wanted, 'photo')} ${wanted === 1 ? 'is' : 'are'} in your package. Each one more costs ${rupees(extraPhotoPaise)}. Previews are small and not edited yet.` : `You chose ${count(chosen.length, 'photo')}.`}</Words>}
        columnWrapperStyle={styles.row}
        contentContainerStyle={styles.list}
        data={shoot.photos}
        extraData={chosen}
        keyExtractor={(photo) => photo.id}
        numColumns={3}
        renderItem={({ item, index }) => {
          const isOn = chosen.includes(item.id)
          return (
            <Press accessibilityLabel={`Photo ${index + 1}${isOn ? ', chosen' : ''}`} accessibilityState={{ selected: isOn }} onPress={() => setLarge(item.id)} style={[styles.cell, isOn && styles.on]}>
              <PrivatePhoto label={`Photo ${index + 1}`} path={pathOf(item.id)} style={styles.small} token={user.token} />
              {isOn && <Words style={styles.mark}>Chosen</Words>}
            </Press>
          )
        }}
      />
      {isOpen && (
        <Footer problem="">
          <Words style={text.strong}>{missing > 0 ? `Choose ${missing} more` : `${count(picked.length, 'photo')} chosen${extra ? `, ${extra} extra for ${rupees(extra * extraPhotoPaise)}` : ''}`}</Words>
          <Btn disabled={missing > 0} label="Go on" onPress={() => setAsking(true)} />
        </Footer>
      )}
      {large && (
        <Large
          button={isOpen ? { label: picked.includes(large) ? 'Do not take this one' : 'Choose this photo', onPress: () => toggle(large) } : undefined}
          ids={shoot.photos.map((photo) => photo.id)}
          now={large}
          onClose={() => setLarge(undefined)}
          onShow={setLarge}
          pathOf={pathOf}
          user={user}
        />
      )}
      {isAsking && (
        <Sheet footer={<Btn busy={busy} label="Send my choice" onPress={() => void send()} />} onClose={() => setAsking(false)} title="Send your choice?">
          <Line name="In your package" value={count(wanted, 'photo')} />
          {extra > 0 && <Line name={count(extra, 'extra photo')} value={rupees(extra * extraPhotoPaise)} />}
          <Field label="Wishes for the editing (optional)" maxLength={500} multiline onChangeText={setNote} placeholder="A little brighter, remove the leash" value={note} />
          <Words>You cannot change the choice after this. The edited photos then come at most {count(deliveryDays, 'day')} from today. The rest of the price is to pay now, before the photos open.</Words>
          {problem !== '' && <Words style={text.error}>{problem}</Words>}
        </Sheet>
      )}
    </>
  )
}

/** The edited photos, large. */
export function FinalPhotos({ id, user, onBack }: { id: string; user: User; onBack: () => void }) {
  const { data: shoot, error, reload } = useShoot(id)
  const [large, setLarge] = useState<string>()
  if (!shoot) return <Waiting error={error} onBack={onBack} onRetry={() => void reload()} title="Your photos" />
  const photos = shoot.canDownload ? shoot.photos.filter(({ hasFinal, isChosen }) => hasFinal && isChosen) : []
  const pathOf = (photoId: string) => `/pet-care/shoots/${id}/photos/${photoId}/final`
  return (
    <>
      <Header onBack={onBack} title="Your photos" />
      <FlatList
        ListEmptyComponent={<Notice body="They open when they are delivered and everything is paid." icon={icons.gallery} title="No photos to open" />}
        ListHeaderComponent={photos.length ? <Words style={styles.intro}>Tap a photo to see it on the whole screen.{shoot.keepUntil ? ` You can open them until ${showDay(shoot.keepUntil)}.` : ''}</Words> : undefined}
        columnWrapperStyle={styles.row}
        contentContainerStyle={styles.list}
        data={photos}
        keyExtractor={(photo) => photo.id}
        numColumns={2}
        renderItem={({ item, index }) => (
          <Press accessibilityLabel={`Open photo ${index + 1}`} onPress={() => setLarge(item.id)} style={[styles.cell, styles.half]}>
            <PrivatePhoto label={`Photo ${index + 1}`} path={pathOf(item.id)} style={styles.small} token={user.token} />
          </Press>
        )}
      />
      {large && <Large ids={photos.map((photo) => photo.id)} now={large} onClose={() => setLarge(undefined)} onShow={setLarge} pathOf={pathOf} user={user} />}
    </>
  )
}

/** One photo on the whole screen, with the ones before and after it. */
function Large({ ids, now, pathOf, user, button, onShow, onClose }: {
  ids: string[]; now: string; pathOf: (id: string) => string; user: User; button?: { label: string; onPress: () => void } | undefined; onShow: (id: string) => void; onClose: () => void
}) {
  const { top, bottom } = useSafeAreaInsets()
  const at = ids.indexOf(now)
  const [before, after] = [ids[at - 1], ids[at + 1]]
  return (
    <Modal animationType="fade" navigationBarTranslucent onRequestClose={onClose} statusBarTranslucent visible>
      <View accessibilityViewIsModal style={[styles.large, { paddingBottom: bottom + 12, paddingTop: top + 12 }]}>
        <Words style={styles.number}>{at + 1} of {ids.length}</Words>
        <PrivatePhoto isWhole label={`Photo ${at + 1}`} path={pathOf(now)} style={styles.whole} token={user.token} />
        {button && <Btn label={button.label} onPress={button.onPress} />}
        <View style={styles.row}>
          <View style={styles.third}><Btn disabled={!before} label="Back" onPress={() => before && onShow(before)} tone="plain" /></View>
          <View style={styles.third}><Btn disabled={!after} label="Next" onPress={() => after && onShow(after)} tone="plain" /></View>
          <View style={styles.third}><Btn label="Close" onPress={onClose} tone="plain" /></View>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  cell: { borderColor: k.page, borderRadius: 14, borderWidth: 3, flex: 1, maxWidth: '33%', overflow: 'hidden' },
  half: { maxWidth: '50%' },
  intro: { marginBottom: 6 },
  large: { backgroundColor: k.page, flex: 1, gap: 12, paddingHorizontal: 16 },
  list: { gap: 6, padding: 16 },
  mark: { backgroundColor: k.accent, bottom: 0, color: k.white, fontSize: 12, fontWeight: '700', left: 0, paddingVertical: 3, position: 'absolute', right: 0, textAlign: 'center' },
  number: { textAlign: 'center' },
  on: { borderColor: k.accent },
  row: { flexDirection: 'row', gap: 6 },
  small: { aspectRatio: 1, borderRadius: 10, width: '100%' },
  third: { flex: 1 },
  whole: { flex: 1, width: '100%' },
})
