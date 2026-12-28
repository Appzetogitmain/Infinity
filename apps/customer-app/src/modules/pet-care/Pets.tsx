import { StyleSheet, View } from 'react-native'
import { speciesNames } from '@shared/contracts/pet-care'
import type { PetDto } from '@shared/contracts/pet-care'
import { ageOf, missingOf, vaccinationLine } from './model'
import { Body, Btn, Header, Photo, Press, StatusPill, Words, box, icons, k, text } from './parts'

/** Every pet of the customer. */
export function Pets({ pets, onBack, onOpen, onAdd }: { pets: PetDto[]; onBack: () => void; onOpen: (id: string) => void; onAdd: () => void }) {
  return (
    <>
      <Header onBack={onBack} title="My pets" />
      <Body>
        {pets.map((pet) => <PetCard key={pet.id} onPress={() => onOpen(pet.id)} pet={pet} />)}
        <Btn icon={icons.plus} label="Add another pet" onPress={onAdd} tone="plain" />
      </Body>
    </>
  )
}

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
  card: { alignItems: 'center', flexDirection: 'row', gap: 14 },
  photo: { borderRadius: 18, height: 84, width: 84 },
  words: { flex: 1, gap: 3 },
  name: { color: k.text, fontSize: 17, fontWeight: '700', lineHeight: 22 },
  pill: { alignSelf: 'flex-start', marginVertical: 3 },
})
