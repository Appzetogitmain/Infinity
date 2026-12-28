import { useCallback, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { photographerCardSchema, shootCardSchema, shootPlaceNames, shootPlaces, shootStyleNames, shootStyles } from '@shared/contracts/pet-care/photography'
import type { PhotographerCard, ShootPlace, ShootStyle } from '@shared/contracts/pet-care/photography'
import { speciesNames } from '@shared/contracts/pet-care'
import type { PetDto } from '@shared/contracts/pet-care'
import { z } from 'zod'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { Stack, usePages } from '../../kit/pages'
import { useLoad } from '../../kit/useLoad'
import type { FeatureProps } from './features'
import { showKm, showTime } from './model'
import { Body, Btn, Chip, Failed, Header, Loading, Notice, Photos, Pick, Press, SectionHead, Stars, StatusPill, Words, box, icons, text } from './parts'
import { AskShoot, Photographer } from './PhotographyAsk'
import { ChoosePhotos, FinalPhotos } from './PhotographyPhotos'
import { stageWords } from './PhotographyParts'
import { Shoot } from './PhotographyShoot'

type Route =
  | { name: 'photographer'; id: string }
  | { name: 'ask'; id: string; packageId: string }
  | { name: 'shoot'; id: string }
  | { name: 'choose'; id: string }
  | { name: 'photos'; id: string; photoId?: string }

export function PhotographyPages(props: FeatureProps) {
  const { user, pet, startId, onBack, onChanged, onAddPet } = props
  const { pages, open, back, reset } = usePages<Route>()
  const shoot = (id: string, onLeave: () => void) => (
    <Shoot id={id} onAgain={(providerId) => open({ id: providerId, name: 'photographer' })} onBack={onLeave} onChanged={onChanged} onChoose={() => open({ id, name: 'choose' })} onPhotos={() => open({ id, name: 'photos' })} user={user} />
  )
  return (
    <Stack
      back={back}
      first={(isInFront) => (startId ? shoot(startId, onBack) : pet ? (
        <FindPhotographer {...props} isInFront={isInFront} onPhotographer={(id) => open({ id, name: 'photographer' })} onShoot={(id) => open({ id, name: 'shoot' })} pet={pet} />
      ) : (
        <><Header onBack={onBack} title="Photo session" /><Notice action={{ label: 'Add a pet', onPress: onAddPet }} body="The photographer wants to know who comes." title="Add your pet first" /></>
      ))}
      onClose={onBack}
      pages={pages}
      show={(page) => {
        if (page.name === 'shoot') return shoot(page.id, back)
        if (page.name === 'choose') return <ChoosePhotos id={page.id} onBack={back} onChanged={onChanged} user={user} />
        if (page.name === 'photos') return <FinalPhotos id={page.id} onBack={back} user={user} />
        if (page.name === 'photographer') return <Photographer id={page.id} onAsk={(packageId) => open({ id: page.id, name: 'ask', packageId })} onBack={back} />
        if (!pet) return <><Header onBack={back} title="Photo session" /><Notice action={{ label: 'Add a pet', onPress: onAddPet }} body="The photographer wants to know who comes." title="Add your pet first" /></>
        return (
          <AskShoot
            address={props.address}
            id={page.id}
            onAddress={props.onAddress}
            onBack={back}
            onDone={async (id) => {
              await onChanged()
              reset({ id, name: 'shoot' })
            }}
            packageId={page.packageId}
            pet={pet}
          />
        )
      }}
    />
  )
}

const places = [['any', 'Anywhere'], ...shootPlaces.map((place) => [place, shootPlaceNames[place]] as const)] as const
const styles = [['any', 'Every style'], ...shootStyles.map((style) => [style, shootStyleNames[style]] as const)] as const
const loadShoots = () => api('/pet-care/shoots', z.array(shootCardSchema))

/** The sessions of this customer, and the photographers near the address. */
function FindPhotographer({ pet, pets, near, isInFront, onPetId, onAddress, onBack, onPhotographer, onShoot }: FeatureProps & {
  pet: PetDto; isInFront: boolean; onPhotographer: (id: string) => void; onShoot: (id: string) => void
}) {
  const [place, setPlace] = useState<ShootPlace | 'any'>('any')
  const [style, setStyle] = useState<ShootStyle | 'any'>('any')
  const [isAll, setAll] = useState(false)
  const [latitude, longitude] = [near?.latitude, near?.longitude]
  const find = useCallback(async (): Promise<PhotographerCard[]> => {
    if (latitude === undefined || longitude === undefined) return []
    const more = `${place === 'any' ? '' : `&place=${place}`}${style === 'any' ? '' : `&style=${style}`}`
    return api(`/pet-care/photographers?petId=${pet.id}&latitude=${latitude}&longitude=${longitude}${more}`, z.array(photographerCardSchema))
  }, [latitude, longitude, pet.id, place, style])
  const found = useLoad(find)
  const mine = useLoad(loadShoots, isInFront ? 15_000 : 0, 'pet-care/shoots')
  const shoots = mine.data ?? []
  const shown = isAll ? shoots : shoots.filter(({ stage }) => stage !== 'over' && stage !== 'delivered').slice(0, 3)
  return (
    <>
      <Header onBack={onBack} title="Photo session" />
      <Body>
        {pets.length > 1 && (
          <ScrollView contentContainerStyle={box.chips} horizontal showsHorizontalScrollIndicator={false} style={box.bleed}>
            {pets.map((one) => <Chip key={one.id} label={one.name} on={one.id === pet.id} onPress={() => onPetId(one.id)} />)}
          </ScrollView>
        )}
        {shoots.length > 0 && <SectionHead title="Your sessions" />}
        {mine.error && !mine.data && <Failed error={mine.error} onRetry={() => void mine.reload()} />}
        {shown.map((one) => (
          <Press accessibilityLabel={`Photo session for ${one.pet.name}, ${stageWords(one).label}`} key={one.id} onPress={() => onShoot(one.id)} style={box.card}>
            <View style={box.between}><Words style={[text.strong, box.fill]}>{one.package.name} for {one.pet.name}</Words><StatusPill {...stageWords(one)} /></View>
            <Words>{one.provider.name} · {showTime(one.startsAt)}</Words>
          </Press>
        ))}
        {shoots.length > shown.length && <Btn label="Show all sessions" onPress={() => setAll(true)} tone="plain" />}

        <SectionHead title="Find a photographer" />
        <Pick label="Where" onPick={setPlace} options={places} value={place} />
        <Pick label="Style" onPick={setStyle} options={styles} value={style} />
        {!near ? <Notice action={{ label: 'Choose an address', onPress: onAddress }} body="Then we show photographers near you." icon={icons.pin} title="Where are you?" />
        : found.isLoading ? <Loading />
        : !found.data ? <Failed error={found.error ?? ''} onRetry={() => void found.reload()} />
        : found.data.length === 0 ? <Notice body={`Nobody near you offers this for a ${speciesNames[pet.species].toLowerCase()}. Try another place or style.`} icon={icons.camera} title="No photographer found" />
        : found.data.map((one) => (
          <Press accessibilityLabel={`Open ${one.name}`} key={one.id} onPress={() => onPhotographer(one.id)} style={box.card}>
            <Photos photos={one.photos.length ? one.photos : [one.image].filter(Boolean)} />
            <View style={box.between}><Words style={[text.strong, box.fill]}>{one.name}</Words><Words style={text.strong}>from {rupees(one.fromPaise)}</Words></View>
            <View style={box.row}>
              {one.ratingCount > 0 ? <><Stars value={one.rating} /><Words>{one.rating} from {one.ratingCount}</Words></> : <Words>No reviews yet</Words>}
            </View>
            <Words>{[one.area || one.city, showKm(one.distanceKm)].join(' · ')}</Words>
          </Press>
        ))}
      </Body>
    </>
  )
}
