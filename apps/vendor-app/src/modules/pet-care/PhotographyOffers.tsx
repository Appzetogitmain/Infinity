import { useCallback, useState } from 'react'
import { portfolioInputSchema, portfolioSchema, shootPackageInputSchema, shootPackageSchema, shootPlaceNames, shootPlaces, shootStyleNames, shootStyles } from '@shared/contracts/pet-care/photography'
import type { PortfolioDto, ShootPackage, ShootPlace, ShootStyle } from '@shared/contracts/pet-care/photography'
import type { OwnedProviderDto } from '@shared/contracts/pet-care/partner'
import { Images, Package, Plus } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Input, Link, Loading, Page, Row, Sheet, Strong, Tag, Text, useSay } from '../../ui'
import { useBusy, useLoad } from '../../useLoad'
import { inForm, rupees, toCount, toPaise } from './model'
import { Check, PhotoField, Photos } from './parts'
import { count } from './PhotographyParts'
import { whyOf } from './why'

const styleOptions = shootStyles.map((style) => [style, shootStyleNames[style]] as const)
const placeOptions = shootPlaces.map((place) => [place, shootPlaceNames[place]] as const)
const firstProblems = (issues: readonly { path: PropertyKey[]; message: string }[]) =>
  Object.fromEntries([...issues].reverse().map(({ path, message }) => [String(path[0] ?? 'all'), message])) as Record<string, string>
const problemText = (text: string | undefined) => (text ? <Text size="caption" tone="danger">{text}</Text> : null)

export function Packages({ path, onBack, onOpen }: { path: string; onBack: () => void; onOpen: (item?: ShootPackage) => void }) {
  const load = useCallback(() => api(`${path}/photography/packages`, z.array(shootPackageSchema)), [path])
  const { data, error, reload } = useLoad(load)
  return (
    <Page onBack={onBack} onRefresh={reload} title="Packages">
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data?.length === 0 && <Empty icon={Package}>Add your first package. Without one, nobody can book you.</Empty>}
      {data?.map((item) => (
        <Box key={item.id} onPress={() => onOpen(item)}>
          <Row>
            <Fill><Strong>{item.name}</Strong></Fill>
            {!item.isActive && <Tag label="Switched off" />}
          </Row>
          <Text>{rupees(item.pricePaise)}, {count(item.photos, 'edited photo')}, {item.minutes} minutes</Text>
          <Text size="caption" tone="muted">{shootStyleNames[item.style]} · {shootPlaceNames[item.place]} · ready in {count(item.deliveryDays, 'day')}</Text>
        </Box>
      ))}
      {data && <Button icon={Plus} label="Add a package" onPress={() => onOpen()} />}
    </Page>
  )
}

export function PackageForm({ path, provider, item, onBack }: { path: string; provider: OwnedProviderDto; item?: ShootPackage | undefined; onBack: () => void }) {
  const say = useSay()
  const [style, setStyle] = useState<ShootStyle | undefined>(item?.style)
  const [place, setPlace] = useState<ShootPlace>(item?.place ?? 'studio')
  const [isActive, setActive] = useState(item?.isActive ?? true)
  const [words, setWords] = useState({
    about: item?.about ?? '', deliveryDays: String(item?.deliveryDays ?? 7), extraPhoto: item ? inForm(item.extraPhotoPaise) : '', maxAnimals: String(item?.maxAnimals ?? 1), maxPeople: String(item?.maxPeople ?? 0),
    meetingPoint: item?.meetingPoint ?? '', minutes: String(item?.minutes ?? 60), name: item?.name ?? '', photos: String(item?.photos ?? 10), price: item ? inForm(item.pricePaise) : '',
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, run] = useBusy()
  const field = (name: keyof typeof words, error: string = name) => ({ error: errors[error], onChangeText: (text: string) => setWords((now) => ({ ...now, [name]: text })), value: words[name] })
  const cannotGo = place !== 'studio' && !provider.homeRadiusKm
  const save = () =>
    run(async () => {
      const form = shootPackageInputSchema.safeParse({
        about: words.about, deliveryDays: toCount(words.deliveryDays) ?? 0, extraPhotoPaise: toPaise(words.extraPhoto) ?? 0, isActive, maxAnimals: toCount(words.maxAnimals) ?? 0, maxPeople: toCount(words.maxPeople) ?? 99,
        meetingPoint: place === 'outdoor' ? words.meetingPoint : '', minutes: toCount(words.minutes) ?? 0, name: words.name, photos: toCount(words.photos) ?? 0, place, pricePaise: toPaise(words.price) ?? 0, style,
      })
      if (!form.success) return setErrors(firstProblems(form.error.issues))
      setErrors({})
      try {
        await api(`${path}/photography/packages${item ? `/${item.id}` : ''}`, shootPackageSchema, { body: form.data, method: item ? 'PUT' : 'POST' })
        say('Saved', 'success')
        onBack()
      } catch (e) {
        setErrors({ all: whyOf(e) })
      }
    })
  return (
    <Page onBack={onBack} title={item ? 'Change the package' : 'New package'}>
      <Box>
        <Input label="Name" maxLength={80} placeholder="Classic portrait" {...field('name')} />
        <Input label="What is in it (optional)" maxLength={500} multiline {...field('about')} />
        <Choices label="Style" onPress={setStyle} options={styleOptions} value={style} />
        {problemText(errors.style)}
        <Choices label="Place" onPress={setPlace} options={placeOptions} value={place} />
        {cannotGo && <Text size="caption" tone="danger">First write in your details how far you go. Then set your hours for home visits: sessions at home and outdoors use them.</Text>}
        {!cannotGo && place !== 'studio' && <Text size="caption" tone="muted">Free times come from your hours for home visits.</Text>}
        {place === 'outdoor' && <Input label="Where you meet" maxLength={200} placeholder="Main gate of the park" {...field('meetingPoint')} />}
      </Box>
      <Box>
        <Input inputMode="numeric" label="Length in minutes" maxLength={3} {...field('minutes')} />
        <Input inputMode="numeric" label="Animals at most" maxLength={2} {...field('maxAnimals')} />
        <Input inputMode="numeric" label="People in the photos at most" maxLength={2} {...field('maxPeople')} />
        <Input inputMode="numeric" label="Edited photos in the price" maxLength={3} {...field('photos')} />
        <Input inputMode="numeric" label="Days until the photos are ready" maxLength={2} {...field('deliveryDays')} />
        <Text size="caption" tone="muted">You have so many days for the previews after the session, and again for the edited photos after the owner chose. Each late day costs you a part of the price.</Text>
      </Box>
      <Box>
        <Input inputMode="decimal" label="Price in rupees" {...field('price', 'pricePaise')} />
        <Input inputMode="decimal" label="Price of each extra photo in rupees" {...field('extraPhoto', 'extraPhotoPaise')} />
        <Check label="Customers can book it" onChange={setActive} value={isActive} />
        <Text size="caption" tone="muted">Sessions that were asked for before keep what was agreed.</Text>
      </Box>
      {problemText(errors.all)}
      <Button busy={busy} disabled={cannotGo} label="Save" onPress={() => void save()} />
    </Page>
  )
}

const portfolioList = z.array(portfolioSchema)
export function Portfolio({ path, onBack }: { path: string; onBack: () => void }) {
  const say = useSay()
  const at = `${path}/photography/portfolio`
  const load = useCallback(() => api(at, portfolioList), [at])
  const { data, error, reload } = useLoad(load)
  const [open, setOpen] = useState<'add' | PortfolioDto>()
  const [busy, run] = useBusy()
  const close = useCallback(() => setOpen(undefined), [])
  const remove = (id: string) =>
    run(async () => {
      try {
        await api(`${at}/${id}`, portfolioList, { method: 'DELETE' })
        await reload()
        close()
      } catch (e) {
        say(whyOf(e))
      }
    })
  return (
    <Page
      onBack={onBack}
      onRefresh={reload}
      overlay={open === 'add' ? <AddPhoto at={at} onClose={close} onDone={reload} /> : open ? (
        <Sheet onClose={close} title="Remove this photo?">
          <Photos photos={[open.photo]} />
          <Text>Customers do not see it any more.</Text>
          <Button busy={busy} label="Remove" onPress={() => void remove(open.id)} tone="danger" />
        </Sheet>
      ) : undefined}
      title="Portfolio"
    >
      <Text tone="muted">Photos of a session come here from the page of that session, only when the owner allows it. They go away when the owner takes that back.</Text>
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data?.length === 0 && <Empty icon={Images}>Add photos of your past work. Owners look at them first.</Empty>}
      {data?.map((one) => (
        <Box key={one.id}>
          <Row>
            <Photos photos={[one.photo]} />
            <Fill>
              <Strong>{one.words || shootStyleNames[one.style]}</Strong>
              <Text size="caption" tone="muted">{shootStyleNames[one.style]} · {shootPlaceNames[one.place]}{one.isFromSession ? ' · allowed by the owner' : ''}</Text>
              <Link danger label="Remove" onPress={() => setOpen(one)} />
            </Fill>
          </Row>
        </Box>
      ))}
      {data && <Button icon={Plus} label="Add a photo" onPress={() => setOpen('add')} />}
    </Page>
  )
}

function AddPhoto({ at, onClose, onDone }: { at: string; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [photos, setPhotos] = useState<string[]>([])
  const [style, setStyle] = useState<ShootStyle>()
  const [place, setPlace] = useState<ShootPlace>()
  const [words, setWords] = useState('')
  const [isMine, setMine] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, run] = useBusy()
  const save = () =>
    run(async () => {
      const form = portfolioInputSchema.safeParse({ photo: photos[0] ?? '', place, style, words })
      const wrong = { ...(form.success ? {} : firstProblems(form.error.issues)), ...(isMine ? {} : { isMine: 'Only show photos that you may show.' }) }
      if (!form.success || !isMine) return setErrors(wrong)
      setErrors({})
      try {
        await api(at, portfolioList, { body: form.data, method: 'POST' })
        await onDone()
        onClose()
      } catch (e) {
        setErrors({ all: whyOf(e) })
      }
    })
  return (
    <Sheet onClose={onClose} title="Add past work">
      <PhotoField label="Photo" max={1} onChange={setPhotos} photos={photos} />
      {problemText(errors.photo)}
      <Choices label="Style" onPress={setStyle} options={styleOptions} value={style} />
      {problemText(errors.style)}
      <Choices label="Place" onPress={setPlace} options={placeOptions} value={place} />
      {problemText(errors.place)}
      <Input error={errors.words} label="A few words (optional)" maxLength={120} onChangeText={setWords} value={words} />
      <Check label="I took this photo, and the owner of the pet allows me to show it" onChange={setMine} value={isMine} />
      {problemText(errors.isMine)}
      {problemText(errors.all)}
      <Button busy={busy} label="Add" onPress={() => void save()} />
    </Sheet>
  )
}
