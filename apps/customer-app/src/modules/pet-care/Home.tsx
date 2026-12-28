import { ScrollView, StyleSheet, View } from 'react-native'
import { speciesNames } from '@shared/contracts/pet-care'
import type { BookingDto, PetDto, WalkDto } from '@shared/contracts/pet-care'
import type { FeatureId, Going as Other } from '@shared/contracts/pet-care/features'
import type { StayDto } from '@shared/contracts/pet-care/stays'
import { rupees } from '../../kit/format'
import { bookingWords, isCurrent, showTime, walkWords } from './model'
import { PetCard } from './Pets'
import { StayRow } from './Stay'
import { featureList } from './features'
import { Body, Btn, Failed, Header, Loading, Notice, Photo, Press, SectionHead, StatusPill, TextLink, Tile, Words, box, icons, k, text } from './parts'

export type Going = { bookings: BookingDto[]; walks: WalkDto[]; stays: StayDto[]; others: Other[] }
type One = BookingDto | WalkDto | StayDto | Other
type Openers = { onBooking: (id: string) => void; onOpenWalk: (id: string) => void; onStay: (id: string) => void; onFeature: (id: FeatureId, startId?: string) => void }
const everything = (going: Going | undefined): One[] => [...(going?.bookings ?? []), ...(going?.walks ?? []), ...(going?.stays ?? []), ...(going?.others ?? [])]
const dayOf = (one: One) => ('feature' in one ? one.at : 'nights' in one ? one.firstDay : one.startsAt)
const isNow = (one: One) => ('feature' in one ? one.isCurrent : isCurrent(one))
const asks = (one: One) => ('feature' in one ? one.ask !== '' : one.duePaise > 0)
/** More of them would push away what can be booked. */
const SHOWN = 5
const OneRow = ({ one, onBooking, onOpenWalk, onStay, onFeature }: Openers & { one: One }) =>
  'feature' in one ? <OtherRow one={one} onPress={() => onFeature(one.feature, one.id)} />
  : 'nights' in one ? <StayRow onPress={() => onStay(one.id)} stay={one} />
  : 'pets' in one ? <WalkRow onPress={() => onOpenWalk(one.id)} walk={one} />
  : <BookingRow booking={one} onPress={() => onBooking(one.id)} />
type Loaded<T> = { data: T | undefined; error: string | undefined; reload: () => Promise<void> }

/** The first page of the module: the pets, what can be booked for them, and what is going on. */
export function Home({ pets, going, onClose, onAdd, onPet, onPets, onFind, onWalk, onBoarding, onDaycare, onEmergency, onBooking, onOpenWalk, onStay, onFeature, onHistory }: {
  pets: Loaded<PetDto[]>
  going: Loaded<Going>
  onClose: () => void
  onAdd: () => void
  onPet: (id: string) => void
  onPets: () => void
  onFind: (work: 'veterinary' | 'grooming') => void
  onWalk: () => void
  onBoarding: () => void
  onDaycare: () => void
  onStay: (id: string) => void
  onFeature: Openers['onFeature']
  onEmergency: () => void
  onBooking: (id: string) => void
  onOpenWalk: (id: string) => void
  onHistory: () => void
}) {
  const list = pets.data
  const all = everything(going.data)
  // First what waits for the owner, then by day.
  const now = all.filter(isNow).sort((a, b) => Number(asks(b)) - Number(asks(a)) || dayOf(a).localeCompare(dayOf(b)))
  return (
    <View style={box.page}>
      <Header icon={icons.paw} onBack={onClose} title="Pet Care" />
      <Body>
        {!list ? (
          pets.error ? <Failed error={pets.error} onRetry={() => void pets.reload()} /> : <Loading />
        ) : list.length === 0 ? (
          <Notice action={{ label: 'Add your pet', onPress: onAdd }} body="Vets, groomers and dog walkers need to know its size and temper before they meet it." title="Who lives with you?" />
        ) : (
          <>
            {list.length === 1 ? (
              <PetCard onPress={() => onPet(list[0]!.id)} pet={list[0]!} />
            ) : (
              <View>
                <SectionHead onAll={onPets} title="My pets" />
                <ScrollView contentContainerStyle={box.rail} horizontal showsHorizontalScrollIndicator={false} style={box.bleed}>
                  {list.map((pet) => (
                    <Press accessibilityLabel={`${pet.name}, ${speciesNames[pet.species]}`} key={pet.id} onPress={() => onPet(pet.id)} style={styles.pet}>
                      <Photo icon={icons.paw} style={styles.petPhoto} uri={pet.photo} />
                      <Words style={styles.petName}>{pet.name}</Words>
                    </Press>
                  ))}
                </ScrollView>
              </View>
            )}
            {list.length === 1 && <View style={styles.center}><TextLink label="Add another pet" onPress={onAdd} /></View>}
          </>
        )}

        {going.error && !going.data ? <Failed error={going.error} onRetry={() => void going.reload()} /> : null}
        {now.length > 0 && (
          <View>
            <SectionHead title="Going on" {...(now.length > SHOWN ? { onAll: onHistory } : {})} />
            <View style={styles.list}>
              {now.slice(0, SHOWN).map((one) => <OneRow key={one.id} one={one} onBooking={onBooking} onFeature={onFeature} onOpenWalk={onOpenWalk} onStay={onStay} />)}
            </View>
          </View>
        )}

        {list && list.length > 0 && (
          <View>
            <SectionHead title="Book for your pet" />
            <View style={styles.list}>
              <Row about="Check-up, vaccination and treatment by a registered vet" icon={icons.shield} onPress={() => onFind('veterinary')} title="Vet and clinic" />
              <Row about="Bath, haircut, nails and tick care, there or at home" icon={icons.sparkle} onPress={() => onFind('grooming')} title="Grooming" />
              <Row about="20, 30 or 60 minutes, with a live map" icon={icons.pin} onPress={onWalk} title="Dog walking" />
              <Row about="Nights at a checked home or hostel, with a photo each day" icon={icons.house} onPress={onBoarding} title="Boarding" />
              <Row about="A day of play and rest while you work" icon={icons.sparkle} onPress={onDaycare} title="Daycare" />
              {rowsOf('care', onFeature)}
            </View>
          </View>
        )}
        {list && (
          <View>
            <SectionHead title="More for animals" />
            <View style={styles.list}>{rowsOf('more', onFeature, list.length === 0)}</View>
          </View>
        )}
        <View style={styles.emergency}>
          <Words style={styles.emergencyTitle}>Is it an emergency?</Words>
          <Words>Poison, an accident or trouble breathing: call the nearest open clinic now.</Words>
          <Btn icon={icons.phone} label="Clinics to call" onPress={onEmergency} tone="plain" />
        </View>
        {all.length > 0 && <Btn icon={icons.receipt} label="Everything you booked" onPress={onHistory} tone="plain" />}
      </Body>
    </View>
  )
}

/** The later features. Without a pet only those that need none. */
const rowsOf = (group: 'care' | 'more', onFeature: Openers['onFeature'], hasNoPet = false) =>
  featureList
    .filter(([, one]) => one.group === group && !(hasNoPet && one.needsPet))
    .map(([id, { title, about, icon }]) => <Row about={about} icon={icon} key={id} onPress={() => onFeature(id)} title={title} />)

const Row = ({ title, about, icon, onPress }: { title: string; about: string; icon: number; onPress: () => void }) => (
  <Press accessibilityLabel={title} onPress={onPress} style={[box.card, box.row]}>
    <Tile icon={icon} />
    <View style={box.fill}>
      <Words style={text.strong}>{title}</Words>
      <Words>{about}</Words>
    </View>
  </Press>
)

export function BookingRow({ booking, onPress }: { booking: BookingDto; onPress: () => void }) {
  const { label, tone } = bookingWords[booking.status]
  const asks = booking.lines.some(({ status }) => status === 'proposed') && ['checked_in', 'in_service'].includes(booking.status)
  return (
    <Press accessibilityLabel={`${booking.service.name} for ${booking.pet.name}, ${label}`} onPress={onPress} style={box.card}>
      <View style={box.between}>
        <Words style={[text.strong, box.fill]}>{booking.service.name} for {booking.pet.name}</Words>
        <StatusPill label={label} tone={tone} />
      </View>
      <Words>{booking.provider.name} · {showTime(booking.startsAt)}</Words>
      {asks && <Words style={styles.ask}>Your answer is needed about an extra charge</Words>}
      {booking.canPayOnline && booking.status === 'completed' && <Words style={styles.ask}>{rupees(booking.duePaise)} still to pay</Words>}
    </Press>
  )
}

export function WalkRow({ walk, onPress }: { walk: WalkDto; onPress: () => void }) {
  const { label, tone } = walkWords[walk.status]
  return (
    <Press accessibilityLabel={`Walk, ${label}`} onPress={onPress} style={box.card}>
      <View style={box.between}>
        <Words style={[text.strong, box.fill]}>Walk for {walk.pets.map(({ name }) => name).join(' and ')}</Words>
        <StatusPill label={label} tone={tone} />
      </View>
      <Words>{walk.minutes} minutes · {showTime(walk.startsAt)}</Words>
      {walk.canPayOnline && walk.status === 'returned' && <Words style={styles.ask}>{rupees(walk.duePaise)} still to pay</Words>}
    </Press>
  )
}

function OtherRow({ one: { title, line, label, tone, ask }, onPress }: { one: Other; onPress: () => void }) {
  return (
    <Press accessibilityLabel={`${title}, ${label}`} onPress={onPress} style={box.card}>
      <View style={box.between}>
        <Words style={[text.strong, box.fill]}>{title}</Words>
        <StatusPill label={label} tone={tone} />
      </View>
      <Words>{line}</Words>
      {ask !== '' && <Words style={styles.ask}>{ask}</Words>}
    </Press>
  )
}

/** Everything that was ever booked, the newest first. */
export function History({ going, onBack, ...open }: { going: Going | undefined; onBack: () => void } & Openers) {
  const all = everything(going).sort((a, b) => dayOf(b).localeCompare(dayOf(a)))
  return (
    <>
      <Header onBack={onBack} title="Everything you booked" />
      <Body>
        {all.length === 0 && <Notice body="What you book shows here." icon={icons.receipt} title="Nothing booked yet" />}
        {all.map((one) => <OneRow key={one.id} one={one} {...open} />)}
      </Body>
    </>
  )
}

const styles = StyleSheet.create({
  pet: { alignItems: 'center', gap: 6, width: 88 },
  petPhoto: { borderRadius: 24, height: 80, width: 80 },
  petName: { color: k.text, fontWeight: '600', textAlign: 'center' },
  list: { gap: 10 },
  center: { alignItems: 'center' },
  ask: { color: k.dark, fontWeight: '700' },
  emergency: { backgroundColor: k.dangerTint, borderRadius: 22, gap: 10, padding: 14 },
  emergencyTitle: { color: k.danger, fontSize: 16, fontWeight: '700' },
})
