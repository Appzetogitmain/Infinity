import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { consentSchema, healthRecordSchema, sizeNames, speciesNames } from '@shared/contracts/pet-care'
import type { HealthRecordDto, PetDto } from '@shared/contracts/pet-care'
import { z } from 'zod'
import { api } from '../../api'
import { useLoad } from '../../kit/useLoad'
import { RecordSheet } from './RecordSheet'
import { ageOf, hasCoat, missingOf, recordKinds, recordLine, recordNames, showDay, showWeight, today, vaccinationLine } from './model'
import type { RecordKind } from './model'
import { Body, Btn, Failed, Header, IconButton, Loading, Photo, Press, SectionHead, Sheet, StatusPill, TextLink, Words, box, icons, k, text } from './parts'
import { whyOf } from './why'

const recordsSchema = z.array(healthRecordSchema)
const consentsSchema = z.array(consentSchema)
const words = (value: string) => value.charAt(0).toUpperCase() + value.slice(1)

/** One pet: who it is, and its vaccinations, allergies and medicines. */
export function Pet({ pet, onBack, onEdit, onChanged, onRemoved }: {
  pet: PetDto
  onBack: () => void
  onEdit: () => void
  /** A vaccination changes what the list of pets says. */
  onChanged: () => Promise<void>
  onRemoved: () => Promise<void>
}) {
  const path = `/pet-care/pets/${pet.id}/health`
  const load = useCallback(() => api(path, recordsSchema), [path])
  const { data: records, error, reload } = useLoad(load)
  const [writing, setWriting] = useState<{ kind: RecordKind; record?: HealthRecordDto }>()
  const [removing, setRemoving] = useState(false)
  const line = vaccinationLine(pet.nextVaccination)
  const missing = missingOf(pet)

  const facts = [
    ['Breed', pet.breed],
    ['Age', pet.birthDate ? `${ageOf(pet.birthDate)}, born ${showDay(pet.birthDate)}` : ''],
    ['Weight', pet.weightGrams === null ? '' : showWeight(pet.weightGrams)],
    ['Size', sizeNames[pet.size]],
    ['Sex', pet.sex === 'unknown' ? '' : words(pet.sex)],
    ['Coat', hasCoat(pet.species) ? words(pet.coat === 'none' ? 'no hair' : pet.coat) : ''],
    ['Temper', words(pet.temperament)],
    ['Microchip', pet.microchip],
  ].filter(([, value]) => value)

  return (
    <>
      <Header onBack={onBack} right={<IconButton icon={icons.edit} label={`Change the details of ${pet.name}`} onPress={onEdit} />} title={pet.name} />
      <Body>
        <View style={styles.top}>
          <Photo icon={icons.paw} style={styles.photo} uri={pet.photo} />
          <View style={styles.words}>
            <Words style={styles.kind}>{speciesNames[pet.species]}</Words>
            <View style={styles.start}>
              <StatusPill label={line.label} tone={line.tone} />
            </View>
            {missing.length > 0 && <Words style={text.small}>Add the {missing.join(' and ')} to complete the profile.</Words>}
          </View>
        </View>

        <View style={box.card}>
          {facts.map(([name, value]) => (
            <View key={name} style={styles.fact}>
              <Words style={styles.factName}>{name}</Words>
              <Words style={styles.factValue}>{value}</Words>
            </View>
          ))}
          {pet.behaviourNote !== '' && <Words style={styles.note}>{pet.behaviourNote}</Words>}
        </View>

        {!records ? (
          error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
        ) : (
          recordKinds.map((kind) => (
            <View key={kind}>
              <SectionHead right={<TextLink label={`Add ${recordNames[kind].one}`} onPress={() => setWriting({ kind })} />} title={recordNames[kind].title} />
              <Records onOpen={(record) => setWriting({ kind, record })} records={records.filter((record) => record.kind === kind)} />
            </View>
          ))
        )}
        <Shared pet={pet} />
        <View style={styles.remove}>
          <TextLink label={`Remove ${pet.name}`} onPress={() => setRemoving(true)} tint={k.danger} />
        </View>
      </Body>
      {writing && (
        <RecordSheet
          kind={writing.kind}
          onClose={() => setWriting(undefined)}
          onDone={async () => {
            await Promise.all([reload(), onChanged()])
            setWriting(undefined)
          }}
          path={path}
          record={writing.record}
        />
      )}
      {removing && <RemoveSheet onClose={() => setRemoving(false)} onRemoved={onRemoved} pet={pet} />}
    </>
  )
}

/** Who may read the health records now. It can be taken back at any time. */
function Shared({ pet }: { pet: PetDto }) {
  const path = `/pet-care/pets/${pet.id}/consents`
  const load = useCallback(() => api(path, consentsSchema), [path])
  const { data: consents, error, reload } = useLoad(load)
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState('')
  const stop = async (id: string) => {
    setBusy(id)
    setProblem('')
    try {
      await api(`${path}/${id}`, consentsSchema, { method: 'DELETE' })
      await reload()
    } catch (e) {
      setProblem(whyOf(e))
    }
    setBusy('')
  }
  return (
    <View>
      <SectionHead title="Who sees these records" />
      {error || problem ? <Words style={text.error}>{problem || error}</Words> : null}
      {consents?.map(({ provider, endsAt }) => (
        <View key={provider.id} style={[box.card, styles.shared]}>
          <View style={box.fill}>
            <Words style={text.strong}>{provider.name}</Words>
            <Words>Until {showDay(today(new Date(endsAt)))}</Words>
          </View>
          <TextLink label={busy === provider.id ? 'Stopping' : 'Stop sharing'} onPress={() => void (busy || stop(provider.id))} tint={k.danger} />
        </View>
      ))}
      <Words style={text.small}>{consents?.length ? 'Everyone else cannot see them.' : 'Only you. A clinic sees them only when you allow it, while you book or on the page of a booking.'}</Words>
    </View>
  )
}

function Records({ records, onOpen }: { records: HealthRecordDto[]; onOpen: (record: HealthRecordDto) => void }) {
  if (!records.length) return <Words>None written down.</Words>
  return (
    <View style={box.card}>
      {records.map((record, i) => {
        const line = recordLine(record)
        const about = (
          <View style={[styles.record, i > 0 && styles.next]}>
            <Words style={text.strong}>{record.title}</Words>
            {line !== '' && <Words>{line}</Words>}
            {record.note !== '' && <Words>{record.note}</Words>}
          </View>
        )
        // What a clinic wrote can only be read.
        return record.writtenBy ? (
          <View key={record.id}>{about}</View>
        ) : (
          <Press accessibilityLabel={`Change ${record.title}`} key={record.id} onPress={() => onOpen(record)}>
            {about}
          </Press>
        )
      })}
    </View>
  )
}

function RemoveSheet({ pet, onClose, onRemoved }: { pet: PetDto; onClose: () => void; onRemoved: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const remove = async () => {
    setBusy(true)
    try {
      await api(`/pet-care/pets/${pet.id}`, z.null(), { method: 'DELETE' })
      await onRemoved()
    } catch (e) {
      setError(whyOf(e))
      setBusy(false)
    }
  }
  return (
    <Sheet footer={<Btn busy={busy} label={`Remove ${pet.name}`} onPress={() => void remove()} tone="danger" />} onClose={onClose} title={`Remove ${pet.name}?`}>
      <Words>You will no longer see this pet or its health records, and cannot bring them back in the app.</Words>
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  top: { alignItems: 'center', flexDirection: 'row', gap: 16 },
  photo: { borderRadius: 24, height: 108, width: 108 },
  words: { flex: 1, gap: 6 },
  kind: { color: k.text, fontSize: 16, fontWeight: '700', lineHeight: 21 },
  start: { alignSelf: 'flex-start' },
  fact: { flexDirection: 'row', gap: 12 },
  factName: { width: 84 },
  factValue: { color: k.text, flex: 1, fontWeight: '600' },
  note: { borderTopColor: k.lineLight, borderTopWidth: 1, paddingTop: 10 },
  record: { gap: 2, minHeight: 40, justifyContent: 'center' },
  next: { borderTopColor: k.lineLight, borderTopWidth: 1, paddingTop: 10 },
  shared: { alignItems: 'center', flexDirection: 'row', marginBottom: 10 },
  remove: { alignItems: 'center', marginTop: 8 },
})
