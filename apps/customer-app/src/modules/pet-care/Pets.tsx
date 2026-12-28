import { StyleSheet, View } from 'react-native'
import { speciesNames } from '@shared/contracts/pet-care'
import type { PetDto } from '@shared/contracts/pet-care'
import { ageOf, missingOf, vaccinationLine } from './model'
import { Icon } from '../../ui'
import { Arrow, Body, Btn, Failed, Header, Loading, Notice, Photo, Press, SectionHead, StatusPill, Words, box, icons, k, text } from './parts'

/** The profile: every pet of the customer, and the ways to what belongs to them. */
export function Pets({ name, pets: { data, error, reload }, onBack, onOpen, onAdd, onAddresses, onBookings, onEmergency }: { name: string; onAddresses: () => void; onBookings: () => void; onEmergency: () => void; pets: { data: PetDto[] | undefined; error: string | undefined; reload: () => Promise<unknown> }; onBack: () => void; onOpen: (id: string) => void; onAdd: () => void }) {
  return (
    <>
      <Header onBack={onBack} title={name || 'Profile'} />
      <Body>
        <SectionHead title="My pets" />
        {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
        {data?.length === 0 && <Notice action={{ label: 'Add a pet', onPress: onAdd }} body="Keep its vaccinations, allergies and medicines in one place. We remind you when something is due." icon={icons.paw} title="Who lives with you?" />}
        {data?.map((pet) => <PetCard key={pet.id} onPress={() => onOpen(pet.id)} pet={pet} />)}
        {data && data.length > 0 && <Btn icon={icons.plus} label="Add another pet" onPress={onAdd} tone="plain" />}
        <SectionHead title="More" />
        <View style={styles.rows}>
          <Row icon={icons.calendar} label="My bookings" onPress={onBookings} />
          <Row icon={icons.pin} label="My addresses" onPress={onAddresses} />
          <Row icon={icons.phone} label="Emergency: clinics to call" onPress={onEmergency} />
        </View>
      </Body>
    </>
  )
}

const Row = ({ icon, label, onPress }: { icon: number; label: string; onPress: () => void }) => (
  <Press accessibilityLabel={label} onPress={onPress} style={[box.card, styles.row]}>
    <Icon size={20} source={icon} tint={k.accent} />
    <Words style={[text.strong, box.fill]}>{label}</Words>
    <Arrow to="right" />
  </Press>
)

export function PetCard({ pet, onPress }: { pet: PetDto; onPress: () => void }) {
  const line = vaccinationLine(pet.nextVaccination)
  const missing = missingOf(pet)
  return (
    <Press accessibilityLabel={`${pet.name}, ${speciesNames[pet.species]}, ${line.label}`} onPress={onPress} style={[box.card, styles.card]}>
      <Photo icon={icons.paw} style={styles.photo} uri={pet.photo} />
      <View style={styles.words}>
        <Words style={styles.name}>{pet.name}</Words>
        <Words>{[pet.breed || speciesNames[pet.species], pet.birthDate && ageOf(pet.birthDate)].filter(Boolean).join(' · ')}</Words>
        <View style={styles.pill}>
          <StatusPill label={line.label} tone={line.tone} />
        </View>
        {missing.length > 0 && <Words style={text.small}>Add the {missing.join(' and ')} to complete the profile.</Words>}
      </View>
    </Press>
  )
}

const styles = StyleSheet.create({
  rows: { gap: 10 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 14 },
  card: { alignItems: 'center', flexDirection: 'row', gap: 14 },
  photo: { borderRadius: 18, height: 84, width: 84 },
  words: { flex: 1, gap: 3 },
  name: { color: k.text, fontSize: 17, fontWeight: '700', lineHeight: 22 },
  pill: { alignSelf: 'flex-start', marginVertical: 3 },
})
