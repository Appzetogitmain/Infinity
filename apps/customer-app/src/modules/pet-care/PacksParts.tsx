import { useCallback } from 'react'
import { View } from 'react-native'
import { packSchema } from '@shared/contracts/pet-care/packs'
import type { PackDto, PackKind } from '@shared/contracts/pet-care/packs'
import { z } from 'zod'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { showDay } from './model'
import { Option, TextLink, Words, box, text } from './parts'

const packsSchema = z.array(packSchema)
export const fetchPacks = () => api('/pet-care/packs', packsSchema)

/** "3 days", or "1 lesson" in a pack of a trainer. */
export const unitWords = (count: number, kind: PackKind) => `${count} ${kind === 'training' ? 'lesson' : 'day'}${count === 1 ? '' : 's'}`
/** What is left and not booked yet. */
export const freeOf = ({ left, booked }: Pick<PackDto, 'left' | 'booked'>) => Math.max(0, left - booked)

const fetchNone = () => Promise.resolve<PackDto[]>([])
/** Packs that can pay this day. In boarding there are none, so nothing is asked. */
export function usePacksFor({ isDaycare, petId, spaceId, day }: { isDaycare: boolean; petId: string; spaceId: string; day: string }) {
  const { data, error, isLoading, reload } = useLoad(isDaycare ? fetchPacks : fetchNone)
  const packs = (data ?? []).filter((pack) => pack.status === 'active' && pack.pet.id === petId && pack.space?.id === spaceId && freeOf(pack) > 0 && (pack.endsOn ?? '') >= day)
  return { error: isLoading ? undefined : error, isLoading, packs, reload: useCallback(() => void reload(), [reload]) }
}

export const ONLINE = 'online'
/** How a daycare day is paid. Shown only to someone who has a pack for it. */
export function PayWith({ packs, value, onPick, pricePaise, error, onRetry }: {
  packs: PackDto[]; value: string; onPick: (value: string) => void; pricePaise: number; error: string | undefined; onRetry: () => void
}) {
  if (error) {
    return (
      <View style={box.card}>
        <Words style={text.error}>We could not check if you have a pack for this place. {error}</Words>
        <TextLink label="Try again" onPress={onRetry} />
      </View>
    )
  }
  if (!packs.length) return null
  return (
    <View style={box.card}>
      <Words style={text.strong}>How do you want to pay?</Words>
      <View accessibilityRole="radiogroup">
        {packs.map((pack) => <Option key={pack.id} label={`${pack.name}: ${unitWords(freeOf(pack), pack.kind)} free, until ${showDay(pack.endsOn!)}`} on={value === pack.id} onPress={() => onPick(pack.id)} role="radio" />)}
        <Option label={`Pay ${rupees(pricePaise)} for this day`} on={value === ONLINE} onPress={() => onPick(ONLINE)} role="radio" />
      </View>
    </View>
  )
}
