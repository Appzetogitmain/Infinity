import { useCallback } from 'react'
import { View } from 'react-native'
import { providerSchema } from '@shared/contracts/pet-care'
import type { BookingDto } from '@shared/contracts/pet-care'
import { trainingVisitSchema } from '@shared/contracts/pet-care/training'
import { z } from 'zod'
import { api } from '../../api'
import { useLoad } from '../../kit/useLoad'
import { ProviderCard } from './Find'
import { Btn, Failed, Loading, SectionHead, Words, box, icons, text } from './parts'

type Props = { booking: BookingDto; onPlan: ((planId: string) => void) | undefined; onOpen: (providerId: string) => void }

/** What the page of a booking says about training: its plan, and other trainers after a bite. */
export function TrainingPart({ booking: { id, status, service, provider, pet, refusalReason }, onPlan, onOpen }: Props) {
  const load = useCallback(() => api(`/pet-care/training/bookings/${id}`, trainingVisitSchema), [id])
  const { data, error, reload } = useLoad(load, 15_000)
  if (!data) return error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
  const { planId, hasBite } = data
  const isWaiting = service.type === 'assessment' && status === 'completed' && !planId
  return (
    <>
      {isWaiting && <View style={box.card}><Words style={text.strong}>The plan comes next</Words><Words>{provider.name} writes a training plan for {pet.name}. You read it, and then you say yes or no.</Words></View>}
      {planId && (
        <View style={box.card}>
          <Words style={text.strong}>{service.type === 'lesson' ? 'This lesson is part of a training plan' : `There is a training plan for ${pet.name}`}</Words>
          {onPlan ? <Btn label="Open the plan" onPress={() => onPlan(planId)} tone="plain" /> : <Words>Open Training on the first page of Pet Care to see it and to book lessons.</Words>}
        </View>
      )}
      {(hasBite || refusalReason === 'aggression') && <Specialists booking={{ pet, provider }} onOpen={onOpen} />}
    </>
  )
}

const listSchema = z.array(providerSchema)
function Specialists({ booking: { pet, provider }, onOpen }: { booking: Pick<BookingDto, 'pet' | 'provider'>; onOpen: (providerId: string) => void }) {
  const { latitude, longitude } = provider.location
  const load = useCallback(() => api(`/pet-care/providers?work=training&species=${pet.species}&latitude=${latitude}&longitude=${longitude}`, listSchema), [latitude, longitude, pet.species])
  const { data, error, reload } = useLoad(load)
  const others = data?.filter((one) => one.takesAggressive && one.id !== provider.id).slice(0, 3)
  return (
    <>
      <SectionHead icon={icons.shield} title="Trainers with experience" />
      <Words>These trainers work with animals that bite or are very upset. If someone was hurt, please see a doctor first.</Words>
      {!others ? error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
      : others.length === 0 ? <Words>There is no other one near you yet. Please ask your vet for someone who can help.</Words>
      : others.map((one) => <ProviderCard key={one.id} onPress={() => onOpen(one.id)} provider={one} />)}
    </>
  )
}
