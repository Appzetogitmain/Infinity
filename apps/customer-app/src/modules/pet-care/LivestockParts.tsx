import { Linking, StyleSheet, View } from 'react-native'
import { ANIMAL_HELPLINE, farmAnimalNames, farmServiceNames } from '@shared/contracts/pet-care/livestock'
import type { DayPart, FarmVisitDto } from '@shared/contracts/pet-care/livestock'
import type { Address } from '@shared/contracts/addresses'
import { rupees } from '../../kit/format'
import { bookingWords, dayName, showTime, today } from './model'
import { Btn, Line, Words, icons, k, text } from './parts'

/** What a new request begins with: the same herd after a visit, or the same form for another vet. */
export type Again = { visit: FarmVisitDto; isSameVet: boolean }
export type FarmPlace = { address: Address | undefined; onAddress: () => void }

export const partWords: Record<DayPart, string> = { morning: 'morning', afternoon: 'afternoon', evening: 'evening' }
export const herdWords = ({ animal, count }: Pick<FarmVisitDto['herd'], 'animal' | 'count'>) => `${count} ${farmAnimalNames[animal].toLowerCase()}`
export const visitName = ({ kind, herd }: Pick<FarmVisitDto, 'kind' | 'herd'>) => `${farmServiceNames[kind]} for ${herdWords(herd)}`
export const wishWords = (wish: FarmVisitDto['wish']) => (wish ? `${dayName(wish.day, today())}, ${partWords[wish.part]}` : 'As soon as possible')
export const whenWords = ({ startsAt, wish }: Pick<FarmVisitDto, 'startsAt' | 'wish'>) => (startsAt ? showTime(startsAt) : wishWords(wish))
export const stateWords = {
  ...bookingWords,
  checked_in: { label: 'The vet is there', tone: 'live' as const },
  in_service: { label: 'Being treated', tone: 'live' as const },
  no_show: { label: 'Nobody was there', tone: 'off' as const },
}

/** The number of the government comes first when many animals are ill: no form stands before it. */
export const Helpline = () => (
  <View accessibilityRole="alert" style={styles.help}>
    <Words style={text.strong}>Call the government animal helpline now</Words>
    <Words>Many ill or dead animals can mean a disease that spreads. Keep the ill animals apart, do not move or sell any, and do not touch dead ones with bare hands.</Words>
    <Btn icon={icons.phone} label={`Call ${ANIMAL_HELPLINE}`} onPress={() => void Linking.openURL(`tel:${ANIMAL_HELPLINE}`).catch(() => undefined)} tone="danger" />
  </View>
)

type Prices = Pick<FarmVisitDto, 'visitFeePaise' | 'animalsPaise' | 'travelPaise' | 'distanceKm'>
export const PriceLines = ({ price, count }: { price: Prices; count: number }) => (
  <>
    <Line name="Visit fee" value={rupees(price.visitFeePaise)} />
    {price.animalsPaise > 0 && <Line name={`For ${count} ${count === 1 ? 'animal' : 'animals'}`} value={rupees(price.animalsPaise)} />}
    <Line name={`Travel, ${price.distanceKm} km`} value={price.travelPaise > 0 ? rupees(price.travelPaise) : 'Free'} />
  </>
)

const styles = StyleSheet.create({
  help: { backgroundColor: k.dangerTint, borderColor: k.danger, borderRadius: 18, borderWidth: 1, gap: 10, padding: 14 },
})
