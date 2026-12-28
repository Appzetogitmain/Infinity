import { useState } from 'react'
import { Image, Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import { amenityChoices } from '@shared/contracts/food/dining'
import type { DiningDto } from '@shared/contracts/food/dining'
import { ImagePlus, Plus, Trash2 } from 'lucide-react-native'
import { photoUrl } from '../../../api'
import { colors, fs } from '../../../theme'
import { Box, Button, Card, Choices, Fill, Input, Page, Row, Sheet, Text, useSay } from '../../../ui'
import { messageOf, useBusy } from '../../../useLoad'
import { bookable, mixUp } from './model'
import type { Section } from './model'
import { openClock } from './clock'
import { choosePhotos, sendPhoto } from './photos'
import { sections } from './Side'
import type { SaveDining } from './Side'
import { TimeField, TimeSheet } from './TimeField'

type FormProps = { dining: DiningDto; onSave: SaveDining; onBack: () => void }
type Photos = 'placePhotos' | 'menuPhotos'

/** One page of the dining details, opened from the sidebar. */
export function Details({ section, shopId, ...props }: FormProps & { section: Section; shopId: string }) {
  const title = sections[section][1]
  if (section === 'basics') return <Basics {...props} title={title} />
  if (section === 'about') return <About {...props} title={title} />
  if (section === 'facilities') return <Facilities {...props} title={title} />
  return <PhotoPage {...props} isMenu={section === 'menu'} shopId={shopId} title={title} />
}

/** What the clock asks, and where it starts when nothing is chosen yet. */
const clocks = { close: ['When does dining close?', '23:00'], open: ['When does dining open?', '11:00'] } as const

function Basics({ dining, onSave, onBack, title }: FormProps & { title: string }) {
  const [openTime, setOpen] = useState(dining.openTime)
  const [closeTime, setClose] = useState(dining.closeTime)
  const [seats, setSeats] = useState(dining.seats ? String(dining.seats) : '')
  const [picking, setPicking] = useState<'open' | 'close'>()
  const [isTried, setTried] = useState(false)
  const [isBusy, run] = useBusy()

  const times = { close: closeTime, open: openTime }
  const setTime = (which: 'open' | 'close', value: string) => {
    if (which === 'open') setOpen(value)
    else setClose(value)
    setPicking(undefined)
  }
  const pick = (which: 'open' | 'close') => {
    const [title, start] = clocks[which]
    if (!openClock(times[which] || start, title, (value) => setTime(which, value))) setPicking(which)
  }

  const seatCount = /^\d{1,4}$/.test(seats) ? Number(seats) : 0
  const wrong = {
    close: !closeTime && 'Choose a time.',
    open: !openTime && 'Choose a time.',
    seats: (seatCount < 1 || seatCount > 2000) && 'Enter a number from 1 to 2000.',
  }
  const errorOf = (key: keyof typeof wrong) => (isTried && wrong[key]) || undefined
  const save = () => {
    setTried(true)
    if (Object.values(wrong).some(Boolean)) return
    void run(async () => {
      if (await onSave({ closeTime, openTime, seats: seatCount })) onBack()
    })
  }
  return (
    <Page
      bar={<Button busy={isBusy} label="Save" onPress={save} />}
      onBack={onBack}
      overlay={
        picking && (
          <TimeSheet
            onClose={() => setPicking(undefined)}
            onDone={(value) => setTime(picking, value)}
            title={clocks[picking][0]}
            value={times[picking] || clocks[picking][1]}
          />
        )
      }
      title={title}
    >
      <Box>
        <Input error={errorOf('seats')} keyboardType="number-pad" label="Seats for table bookings" maxLength={4} onChangeText={setSeats} placeholder="40" value={seats} />
        <Text size="caption" tone="muted">When these seats are full for a time, customers cannot book that time. A table is kept for two hours.</Text>
      </Box>
      <Box>
        <Row>
          <Fill><TimeField error={errorOf('open')} label="Opens" onPress={() => pick('open')} value={openTime} /></Fill>
          <Fill><TimeField error={errorOf('close')} label="Closes" onPress={() => pick('close')} value={closeTime} /></Fill>
        </Row>
        {bookable(openTime, closeTime) !== '' && <Text>{bookable(openTime, closeTime)}</Text>}
        {mixUp(openTime, closeTime) !== '' && <Text tone="danger">{mixUp(openTime, closeTime)}</Text>}
        <Text size="caption" tone="muted">
          If you close after midnight, choose that time, such as 1:00 am.
        </Text>
      </Box>
    </Page>
  )
}

function About({ dining, onSave, onBack, title }: FormProps & { title: string }) {
  const [about, setAbout] = useState(dining.about)
  const [isBusy, run] = useBusy()
  const save = () => void run(async () => {
    if (await onSave({ about: about.trim() })) onBack()
  })
  return (
    <Page bar={<Button busy={isBusy} label="Save" onPress={save} />} onBack={onBack} title={title}>
      <Input label="What should guests know?" maxLength={1000} multiline onChangeText={setAbout} placeholder="The food you are known for, the mood of the place, parking…" value={about} />
      <Text size="caption" tone="muted">{`${about.length} of 1000 letters`}</Text>
    </Page>
  )
}

function Facilities({ dining, onSave, onBack, title }: FormProps & { title: string }) {
  const [chosen, setChosen] = useState<readonly string[]>(dining.amenities)
  const [own, setOwn] = useState('')
  const [isBusy, run] = useBusy()
  const name = own.trim()
  const flip = (id: string) => setChosen((list) => (list.includes(id) ? list.filter((other) => other !== id) : [...list, id]))
  const options = [...new Set<string>([...amenityChoices, ...dining.amenities, ...chosen])].map((id) => [id, id] as const)
  const save = () => void run(async () => {
    if (await onSave({ amenities: [...chosen] })) onBack()
  })
  return (
    <Page bar={<Button busy={isBusy} label="Save" onPress={save} />} onBack={onBack} title={title}>
      <Box>
        <Choices label="Tap what your place has" onPress={flip} options={options} value={chosen} />
      </Box>
      <Box>
        <Input label="Something else" maxLength={40} onChangeText={setOwn} placeholder="Sea view" value={own} />
        <Button
          disabled={name.length < 2 || chosen.length >= 30}
          icon={Plus}
          label="Add"
          onPress={() => {
            if (!chosen.includes(name)) flip(name)
            setOwn('')
          }}
          tone="soft"
        />
      </Box>
    </Page>
  )
}

const groups = {
  menuPhotos: ['Pages of the menu', 'A clear photo of every page, in order.', 20],
  placePhotos: ['The place', 'Inside, outside, the tables.', 10],
} as const

/** Photos are saved as soon as they are added or taken away, so there is no Save button. */
function PhotoPage({ dining, onSave, onBack, shopId, title, isMenu }: FormProps & { shopId: string; title: string; isMenu: boolean }) {
  const say = useSay()
  const [isBusy, run] = useBusy()
  /** The group a photo is on its way to. */
  const [target, setTarget] = useState<Photos | 'cover'>()
  const [opened, setOpened] = useState<{ image: string; from: Photos | 'cover' }>()

  const add = (to: Photos | 'cover') =>
    void choosePhotos(to === 'cover' ? 1 : groups[to][2] - dining[to].length, say, (photos) =>
      void run(async () => {
        setTarget(to)
        const paths: string[] = []
        try {
          for (const photo of photos) paths.push(await sendPhoto(shopId, photo))
        } catch (e) {
          say(messageOf(e))
        }
        // The ones that did arrive are kept, also when a later one failed.
        if (paths.length) await onSave(to === 'cover' ? { coverImage: paths[0]! } : { [to]: [...dining[to], ...paths] })
        setTarget(undefined)
      })
    )
  const remove = () => {
    if (!opened) return
    const { from, image } = opened
    void run(async () => {
      if (await onSave(from === 'cover' ? { coverImage: '' } : { [from]: dining[from].filter((other) => other !== image) })) setOpened(undefined)
    })
  }

  const group = (id: Photos) => {
    const [name, hint, most] = groups[id]
    const images = dining[id]
    return (
      <Card key={id} title={`${name} (${images.length}/${most})`}>
        <Text size="caption" tone="muted">{hint}</Text>
        <View style={styles.grid}>
          {images.map((image, i) => (
            <Pressable accessibilityLabel={`${name}, photo ${i + 1}`} accessibilityRole="imagebutton" key={image} onPress={() => setOpened({ from: id, image })} style={[styles.tile, isMenu && styles.tall]}>
              <Image source={{ uri: photoUrl(image) }} style={styles.photo} />
              {isMenu && <NativeText style={styles.page}>{i + 1}</NativeText>}
            </Pressable>
          ))}
          {images.length < most && <AddTile isBusy={isBusy} isSending={target === id} label={`Add to ${name.toLowerCase()}`} onPress={() => add(id)} tall={isMenu} />}
        </View>
      </Card>
    )
  }

  return (
    <Page
      onBack={onBack}
      overlay={
        opened && (
          <Sheet onClose={() => setOpened(undefined)} title={isMenu ? 'Menu page' : 'Photo'}>
            <Image resizeMode="contain" source={{ uri: photoUrl(opened.image) }} style={styles.large} />
            <Button busy={isBusy} icon={Trash2} label="Remove this photo" onPress={remove} tone="danger" />
          </Sheet>
        )
      }
      title={title}
    >
      {isMenu ? (
        group('menuPhotos')
      ) : (
        <>
          <Card title="Main photo">
            <Text size="caption" tone="muted">The large photo customers see first in Dining. These photos are only for Dining and do not change the rest of your restaurant.</Text>
            {dining.coverImage ? (
              <>
                <Pressable accessibilityLabel="Main photo" accessibilityRole="imagebutton" onPress={() => setOpened({ from: 'cover', image: dining.coverImage })} style={styles.cover}>
                  <Image source={{ uri: photoUrl(dining.coverImage) }} style={styles.photo} />
                </Pressable>
                <Button busy={isBusy && target === 'cover'} disabled={isBusy} icon={ImagePlus} label="Change" onPress={() => add('cover')} tone="soft" />
              </>
            ) : (
              <Button busy={isBusy && target === 'cover'} disabled={isBusy} icon={ImagePlus} label="Add the main photo" onPress={() => add('cover')} tone="soft" />
            )}
          </Card>
          {group('placePhotos')}
        </>
      )}
    </Page>
  )
}

const AddTile = ({ label, isBusy, isSending, tall, onPress }: { label: string; isBusy: boolean; isSending: boolean; tall: boolean; onPress: () => void }) => (
  <Pressable accessibilityLabel={label} accessibilityRole="button" accessibilityState={{ busy: isSending, disabled: isBusy }} disabled={isBusy} onPress={onPress} style={[styles.tile, styles.add, tall && styles.tall, isBusy && styles.dim]}>
    <ImagePlus color={colors.accent} size={22} />
    <NativeText style={styles.addText}>{isSending ? 'Sending…' : 'Add'}</NativeText>
  </Pressable>
)

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { aspectRatio: 1, borderRadius: 14, overflow: 'hidden', width: '30.5%' },
  tall: { aspectRatio: 0.72 },
  photo: { height: '100%', width: '100%' },
  page: { backgroundColor: 'rgba(17, 24, 39, 0.75)', borderRadius: 8, bottom: 6, color: colors.white, fontSize: fs.label, fontWeight: '700', left: 6, paddingHorizontal: 7, paddingVertical: 2, position: 'absolute' },
  add: { alignItems: 'center', backgroundColor: colors.soft, borderColor: colors.line, borderStyle: 'dashed', borderWidth: 1.5, gap: 4, justifyContent: 'center' },
  addText: { color: colors.accent, fontSize: fs.label, fontWeight: '600' },
  dim: { opacity: 0.55 },
  cover: { aspectRatio: 1.8, borderRadius: 16, overflow: 'hidden' },
  large: { backgroundColor: colors.surfaceLight, borderRadius: 16, height: 360 },
})
