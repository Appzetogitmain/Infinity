import { useState } from 'react'
import { driverSchema } from '@shared/contracts/accounts'
import type { DriverJob } from '@shared/contracts/accounts'
import { StyleSheet, Switch, View } from 'react-native'
import { api } from './api'
import type { Driver } from './auth'
import { Page, Problem, SmallButton, Words } from './parts'
import { Button, Card, Label, color } from './ui'
import { messageOf } from './useLoad'

const groups: { title: string; jobs: { job: DriverJob; label: string; text: string }[] }[] = [
  {
    title: 'Rides',
    jobs: [
      { job: 'ride', label: 'Passenger rides', text: 'Rides inside the city' },
      { job: 'outstation', label: 'Outstation trips', text: 'Trips to another city' },
    ],
  },
  {
    title: 'Delivery',
    jobs: [
      { job: 'food', label: 'Food delivery', text: 'Orders from restaurants' },
      { job: 'grocery', label: 'Grocery delivery', text: 'Orders from stores' },
      { job: 'parcel', label: 'Parcel delivery', text: 'Parcels that customers send' },
      { job: 'beauty', label: 'Beauty products delivery', text: 'Products from salons' },
      { job: 'laundry', label: 'Laundry pickup and return', text: 'Bags from homes to laundry shops, and back' },
    ],
  },
]

const save = (jobs: DriverJob[]) => api('/driver/jobs', driverSchema, { body: { jobs }, method: 'PUT' })

function Jobs({ chosen, isBusy, onChoose }: { chosen: DriverJob[]; isBusy: boolean; onChoose: (job: DriverJob, isOn: boolean) => void }) {
  return (
    <>
      {groups.map(({ title, jobs }) => (
        <Card key={title} title={title}>
          {jobs.map(({ job, label, text }) => (
            <View key={job} style={styles.job}>
              <View style={styles.words}>
                <Label style={styles.label}>{label}</Label>
                <Words>{text}</Words>
              </View>
              <Switch
                accessibilityLabel={label}
                disabled={isBusy}
                onValueChange={(isOn) => onChoose(job, isOn)}
                thumbColor={color.white}
                trackColor={{ false: '#CFCABB', true: color.success }}
                value={chosen.includes(job)}
              />
            </View>
          ))}
        </Card>
      ))}
    </>
  )
}

/** Shown once, when an approved captain opens the app for the first time. */
export function FirstJobsScreen({ driver, onDone, onSkip }: { driver: Driver; onDone: (driver: Driver) => void; onSkip: () => void }) {
  const [chosen, setChosen] = useState<DriverJob[]>([])
  const [isSaving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const finish = async () => {
    setSaving(true)
    setError('')
    try {
      onDone(await save(chosen))
    } catch (reason) {
      setError(messageOf(reason))
      setSaving(false)
    }
  }

  return (
    <Page
      footer={
        <View style={styles.footer}>
          <Problem text={error} />
          <Button busy={isSaving} disabled={!chosen.length} label="Start" onPress={() => void finish()} />
          {/* A server that cannot save must not lock the captain out. */}
          {error !== '' && <SmallButton label="Choose later" onPress={onSkip} />}
        </View>
      }
      subtitle="Turn on everything you want to do. You can change it later in your profile."
      title={`Welcome, ${driver.name.split(' ')[0]}`}
    >
      <Jobs chosen={chosen} isBusy={isSaving} onChoose={(job, isOn) => setChosen((now) => (isOn ? [...now, job] : now.filter((one) => one !== job)))} />
    </Page>
  )
}

/** The captain chooses the jobs they take. A change is saved at once. */
export function ServicesScreen({ driver, onBack, onSaved }: { driver: Driver; onBack: () => void; onSaved: (driver: Driver) => void }) {
  const [isSaving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const chosen: DriverJob[] = [...driver.services, ...driver.deliveries]

  const choose = async (job: DriverJob, isOn: boolean) => {
    setSaving(true)
    setError('')
    try {
      const jobs = isOn ? [...chosen, job] : chosen.filter((one) => one !== job)
      onSaved(await save(jobs))
    } catch (reason) {
      setError(messageOf(reason))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Page onBack={onBack} subtitle="You get requests only for what is on" title="My services">
      <Problem text={error} />
      <Jobs chosen={chosen} isBusy={isSaving} onChoose={(job, isOn) => void choose(job, isOn)} />
    </Page>
  )
}

const styles = StyleSheet.create({
  footer: { gap: 8, padding: 16 },
  job: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingVertical: 10 },
  words: { flex: 1, gap: 2 },
  label: { color: color.text, fontSize: 16, fontWeight: '600' },
})
