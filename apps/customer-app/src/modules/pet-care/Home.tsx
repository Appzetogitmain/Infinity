import { ScrollView, StyleSheet, View } from 'react-native'
import { speciesNames } from '@shared/contracts/pet-care'
import type { BookingDto, PetDto, WalkDto } from '@shared/contracts/pet-care'
import { rupees } from '../../kit/format'
import { bookingWords, isCurrent, showTime, walkWords } from './model'
import { PetCard } from './Pets'
import { Body, Btn, Failed, Header, Loading, Notice, Photo, Press, SectionHead, StatusPill, TextLink, Tile, Words, box, icons, k, text } from './parts'

export type Going = { bookings: BookingDto[]; walks: WalkDto[] }
type Loaded<T> = { data: T | undefined; error: string | undefined; reload: () => Promise<void> }

/** The first page of the module: the pets, what can be booked for them, and what is going on. */
export function Home({ pets, going, onClose, onAdd, onPet, onPets, onFind, onWalk, onEmergency, onBooking, onOpenWalk, onHistory }: {
  pets: Loaded<PetDto[]>
  going: Loaded<Going>
  onClose: () => void
  onAdd: () => void
  onPet: (id: string) => void
  onPets: () => void
  onFind: (work: 'veterinary' | 'grooming') => void
  onWalk: () => void
  onEmergency: () => void
  onBooking: (id: string) => void
  onOpenWalk: (id: string) => void
  onHistory: () => void
}) {
  const list = pets.data
  const { bookings = [], walks = [] } = going.data ?? {}
  const now = [...bookings, ...walks].filter(isCurrent).sort((a, b) => a.startsAt.localeCompare(b.startsAt))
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
            <SectionHead title="Going on" />
            <View style={styles.list}>
              {now.map((one) => ('pets' in one ? <WalkRow key={one.id} onPress={() => onOpenWalk(one.id)} walk={one} /> : <BookingRow booking={one} key={one.id} onPress={() => onBooking(one.id)} />))}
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
            </View>
          </View>
        )}
        <View style={styles.emergency}>
          <Words style={styles.emergencyTitle}>Is it an emergency?</Words>
          <Words>Poison, an accident or trouble breathing: call the nearest open clinic now.</Words>
          <Btn icon={icons.phone} label="Clinics to call" onPress={onEmergency} tone="plain" />
        </View>
        {bookings.length + walks.length > 0 && <Btn icon={icons.receipt} label="All bookings and walks" onPress={onHistory} tone="plain" />}
      </Body>
    </View>
  )
}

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

/** Everything that was ever booked, the newest first. */
export function History({ going, onBack, onBooking, onOpenWalk }: { going: Going | undefined; onBack: () => void; onBooking: (id: string) => void; onOpenWalk: (id: string) => void }) {
  const all = [...(going?.bookings ?? []), ...(going?.walks ?? [])].sort((a, b) => b.startsAt.localeCompare(a.startsAt))
  return (
    <>
      <Header onBack={onBack} title="Bookings and walks" />
      <Body>
        {all.length === 0 && <Notice body="What you book shows here." icon={icons.receipt} title="Nothing booked yet" />}
        {all.map((one) => ('pets' in one ? <WalkRow key={one.id} onPress={() => onOpenWalk(one.id)} walk={one} /> : <BookingRow booking={one} key={one.id} onPress={() => onBooking(one.id)} />))}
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
