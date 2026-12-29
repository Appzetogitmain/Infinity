import { useState } from 'react'
import { chairInputSchema, chairSchema, placeKinds, ownedStaffSchema, staffAvailabilitySchema, staffInputSchema, staffLevels } from '@shared/contracts/beauty'
import type { ChairDto, OwnedStaffDto, StaffInput } from '@shared/contracts/beauty'
import { Armchair, DoorOpen, UserRound } from 'lucide-react-native'
import { api } from '../../api'
import { Box, Button, Card, Choices, Empty, Fill, Input, Link, Page, Row, Segment, Sheet, Tag, Text, useSay } from '../../ui'
import { salonPath } from './data'
import type { Setup } from './data'
import { List, ListRow, SaveBar } from './look'
import { addDays, fromForm, levelNames, plural, showDay, toForm } from './model'
import { DayStepper, HoursEditor, problemsIn, ToggleRow, useAct, useToday } from './parts'
import { Photos, usePhotos } from './Photos'

const parts = { places: 'Chairs and rooms', staff: 'Staff' } as const
export type TeamPart = keyof typeof parts

/** The people and the chairs. Both are needed for every booking. */
export function Team({ setup, part, today, onPart, onStaff, onChair }: {
  setup: Setup
  part: TeamPart
  today: string
  onPart: (part: TeamPart) => void
  onStaff: (staff: OwnedStaffDto) => void
  onChair: (chair: ChairDto) => void
}) {
  const { staff, chairs } = setup
  const isOffToday = (one: OwnedStaffDto) => one.exceptions.some(({ date, slots }) => date === today && !slots.length)
  return (
    <>
      <Segment onChange={onPart} options={[['staff', parts.staff, staff.length], ['places', parts.places, chairs.length]]} value={part} />
      {part === 'staff' ? (
        staff.length === 0 ? <Empty icon={UserRound}>Add the people who work in your salon, and what each of them can do.</Empty> : (
          <List>
            {staff.map((one) => (
              <ListRow
                image={one.photo}
                isOff={!one.isActive}
                key={one.id}
                onPress={() => onStaff(one)}
                person
                sub={`${levelNames[one.level]}, ${plural(one.serviceIds.length, 'service')}`}
                tag={!one.isActive ? <Tag label="Left" /> : one.serviceIds.length === 0 ? <Tag label="No services" tone="warning" /> : isOffToday(one) ? <Tag label="Off today" tone="info" /> : undefined}
                title={one.name}
              />
            ))}
          </List>
        )
      ) : (
        <>
          <Text size="caption" tone="muted">Two visits at the same time need two places. Spa and laser are only booked in a room, skin care and bridal in both.</Text>
          {chairs.length === 0 ? <Empty icon={Armchair}>Add your first chair or room.</Empty> : (
            <List>
              {chairs.map((chair) => (
                <ListRow icon={chair.kind === 'room' ? DoorOpen : Armchair} isOff={!chair.isActive} key={chair.id} onPress={() => onChair(chair)} sub={kindNames[chair.kind]} tag={!chair.isActive && <Tag label="Off" />} title={chair.name} />
              ))}
            </List>
          )}
        </>
      )}
    </>
  )
}

const kindNames = { chair: 'Chair', room: 'Room' } as const

export function ChairSheet({ salonId, chair, onClose, onDone }: { salonId: string; chair?: ChairDto | undefined; onClose: () => void; onDone: () => Promise<void> }) {
  const say = useSay()
  const { act, busy } = useAct()
  const [name, setName] = useState(chair?.name ?? '')
  const [kind, setKind] = useState(chair?.kind ?? 'chair')
  const [isActive, setActive] = useState(chair?.isActive ?? true)
  const send = async () => {
    const checked = chairInputSchema.safeParse({ isActive, kind, name })
    if (!checked.success) return say(checked.error.issues[0]!.message)
    const base = `${salonPath(salonId)}/chairs`
    await act(async () => {
      await api(chair ? `${base}/${chair.id}` : base, chairSchema, { body: checked.data, method: chair ? 'PUT' : 'POST' })
      await onDone()
    })
  }
  return (
    <Sheet onClose={onClose} title={chair ? `Change ${chair.kind}` : 'New chair or room'}>
      <Choices label="What is it?" onPress={setKind} options={placeKinds.map((one) => [one, kindNames[one]] as const)} value={kind} />
      <Input label="Name" maxLength={40} onChangeText={setName} placeholder={`${kindNames[kind]} 1`} value={name} />
      <ToggleRow note="Visits already booked keep it." onChange={setActive} title="In use" value={isActive} />
      <Button busy={busy} label="Save" onPress={() => void send()} />
    </Sheet>
  )
}

const genderOptions = [['female', 'Female'], ['male', 'Male'], ['other', 'Other']] as const

export function StaffForm({ salonId, staff, setup, onBack, onDone }: { salonId: string; staff?: OwnedStaffDto | undefined; setup: Setup; onBack: () => void; onDone: () => Promise<void> }) {
  const say = useSay()
  const { act, busy } = useAct()
  const today = useToday()
  const [name, setName] = useState(staff?.name ?? '')
  const [about, setAbout] = useState(staff?.about ?? '')
  const [qualification, setQualification] = useState(staff?.qualification ?? '')
  const photo = usePhotos([staff?.photo ?? ''])
  const [gender, setGender] = useState<StaffInput['gender'] | undefined>(staff?.gender)
  const [level, setLevel] = useState(staff?.level ?? 'junior')
  const [serviceIds, setServices] = useState<readonly string[]>(staff?.serviceIds ?? [])
  const [isActive, setActive] = useState(staff?.isActive ?? true)
  const [ownHours, setOwnHours] = useState(Boolean(staff?.hours))
  const [hours, setHours] = useState(() => toForm(staff?.hours))
  const [leave, setLeave] = useState(staff?.exceptions ?? [])
  const [leaveDay, setLeaveDay] = useState(addDays(today, 1))
  const [errors, setErrors] = useState<Record<string, string>>({})

  const send = async () => {
    const week = ownHours ? fromForm(hours) : null
    const checked = staffInputSchema.safeParse({ about, gender, hours: week, isActive, level, name, qualification, photo: photo.list[0] ?? '', serviceIds })
    // Days off that are over are not kept.
    const days = staffAvailabilitySchema.safeParse({ exceptions: leave.filter(({ date }) => date >= today), hours: week })
    if (!checked.success || !days.success) {
      setErrors({ ...(checked.success ? {} : problemsIn(checked.error)), ...(gender ? {} : { gender: 'Choose one.' }) })
      return say('Please correct the marked fields.')
    }
    setErrors({})
    const base = `${salonPath(salonId)}/staff`
    await act(async () => {
      const saved = await api(staff ? `${base}/${staff.id}` : base, ownedStaffSchema, { body: checked.data, method: staff ? 'PUT' : 'POST' })
      await api(`${base}/${saved.id}/availability`, ownedStaffSchema, { body: days.data, method: 'PUT' })
      await onDone()
    }, 'Saved.')
  }
  const known = setup.services.map(({ id, name: label }) => [id, label] as const)

  return (
    <Page bar={<SaveBar busy={busy} disabled={photo.busy} onPress={() => void send()} />} onBack={onBack} title={staff ? staff.name : 'New staff member'}>
      <Input error={errors.name} label="Name" maxLength={80} onChangeText={setName} value={name} />
      <Choices label="Gender" onPress={setGender} options={genderOptions} value={gender} />
      {errors.gender ? <Text size="caption" tone="danger">{errors.gender}</Text> : null}
      <Choices label="Experience" onPress={setLevel} options={staffLevels.map((one) => [one, levelNames[one]] as const)} value={level} />
      <Input label="About (optional)" maxLength={300} multiline onChangeText={setAbout} value={about} />
      <Input error={errors.qualification} label="Qualification (needed for laser)" maxLength={120} onChangeText={setQualification} placeholder="Certified laser technician" value={qualification} />
      <Photos error={errors.photo && 'Please add this photo again.'} label="Photo (optional)" photos={photo} />
      <Card title="What can this person do?">
        {known.length ? (
          <>
            <Choices label="Services" onPress={(id) => setServices((now) => (now.includes(id) ? now.filter((one) => one !== id) : [...now, id]))} options={known} value={serviceIds} />
            <Link label="Choose all" onPress={() => setServices(known.map(([id]) => id))} />
          </>
        ) : (
          <Text tone="muted">Add your services first.</Text>
        )}
      </Card>
      <Box>
        <ToggleRow note={ownHours ? 'Only inside the opening hours of the salon.' : 'Works whenever the salon is open.'} onChange={setOwnHours} title="Own working hours" value={ownHours} />
      </Box>
      {ownHours && <HoursEditor errors={errors} form={hours} onChange={setHours} />}
      <Card title="Days off">
        {leave.filter(({ date }) => date >= today).map(({ date }) => (
          <Row key={date}>
            <Fill><Text>{showDay(date, today)}</Text></Fill>
            <Link danger label="Remove" onPress={() => setLeave((now) => now.filter((day) => day.date !== date))} />
          </Row>
        ))}
        <DayStepper date={leaveDay} min={today} onChange={setLeaveDay} today={today} />
        <Button
          disabled={leave.some(({ date }) => date === leaveDay)}
          label={`Off on ${showDay(leaveDay, today)}`}
          onPress={() => setLeave((now) => [...now, { date: leaveDay, reason: '', slots: [] }].sort((a, b) => a.date.localeCompare(b.date)))}
          tone="soft"
        />
        <Text size="caption" tone="muted">Tap Save to keep this. Visits already booked on that day stay: move them yourself.</Text>
      </Card>
      <Box>
        <ToggleRow onChange={setActive} title="Works here" value={isActive} />
      </Box>
    </Page>
  )
}
