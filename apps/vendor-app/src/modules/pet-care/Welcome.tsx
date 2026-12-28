import type { ReactNode } from 'react'
import { useCallback } from 'react'
import { Image, StyleSheet, View } from 'react-native'
import { serviceWorks } from '@shared/contracts/pet-care'
import { hoursSchema, ownedServiceSchema } from '@shared/contracts/pet-care/partner'
import type { OwnedProviderDto } from '@shared/contracts/pet-care/partner'
import { spaceSchema } from '@shared/contracts/pet-care/stays'
import { ArrowRight, Check } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { colors } from '../../theme'
import { Box, Button, Fill, Heading, Page, Row, Strong, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import welcome from './images/welcome.webp'

type Step = { title: string; sub: string; isDone?: boolean; action?: { label: string; onPress: () => void } | undefined }

/** What is done, and the one thing that comes next. Only the first open step has a button. */
export function Steps({ steps }: { steps: readonly Step[] }) {
  const next = steps.findIndex(({ isDone }) => !isDone)
  return (
    <Box>
      {steps.map(({ title, sub, isDone = false, action }, i) => (
        <View accessibilityLabel={`${title}, ${isDone ? 'done' : i === next ? 'next' : 'later'}`} key={title} style={styles.step}>
          <Row>
            <View style={[styles.mark, isDone ? styles.markDone : i === next && styles.markNext]}>
              {isDone ? <Check color={colors.white} size={16} /> : <Strong>{i + 1}</Strong>}
            </View>
            <Fill>
              <Strong>{title}</Strong>
              <Text size="caption" tone="muted">{sub}</Text>
            </Fill>
          </Row>
          {i === next && action ? <Button label={action.label} onPress={action.onPress} /> : null}
        </View>
      ))}
    </Box>
  )
}

/** The first page of someone new: what happens, before anything is asked. */
export function Welcome({ name, onStart, children }: { name: string; onStart: () => void; children: ReactNode }) {
  return (
    <Page title="Pet Care">
      <Image accessible={false} source={welcome} style={styles.picture} />
      <Heading>{name ? `Welcome, ${name.split(' ')[0]!}` : 'Welcome'}</Heading>
      <Text tone="muted">Vets, groomers, walkers, hostels, trainers, shops and more: customers near you look for people who are good with animals.</Text>
      <Steps
        steps={[
          { sub: 'A few short questions. No prices yet.', title: 'Tell us what you do' },
          { sub: 'Your identity paper, and the registration if your work needs one.', title: 'Send your papers' },
          { sub: 'Our team looks at them, and you see here how far it is.', title: 'We check them' },
          { sub: 'You choose your prices and times when you are approved.', title: 'Set your prices and start' },
        ]}
      />
      <Button icon={ArrowRight} label="Start" onPress={onStart} />
      {children}
    </Page>
  )
}

const servicesSchema = z.array(ownedServiceSchema)
const spacesSchema = z.array(spaceSchema)
const none = () => Promise.resolve(undefined)

/** What an approved partner still has to set before customers can book. Shows nothing once it is all there. */
export function GetReady({ provider, path, onServices, onHours, onSpaces }: { provider: OwnedProviderDto; path: string; onServices: () => void; onHours: () => void; onSpaces: () => void }) {
  const hasBookings = provider.works.some((work) => (serviceWorks as readonly string[]).includes(work))
  const isHost = provider.works.some((work) => work === 'boarding' || work === 'daycare')
  const loadServices = useCallback(() => (hasBookings ? api(`${path}/services`, servicesSchema) : none()), [hasBookings, path])
  const loadHours = useCallback(() => (hasBookings ? api(`${path}/hours`, hoursSchema) : none()), [hasBookings, path])
  const loadSpaces = useCallback(() => (isHost ? api(`${path}/spaces`, spacesSchema) : none()), [isHost, path])
  const { data: services } = useLoad(loadServices, 0, `${path}/services`)
  const { data: hours } = useLoad(loadHours, 0, `${path}/hours`)
  const { data: spaces } = useLoad(loadSpaces, 0, `${path}/spaces`)
  const steps: Step[] = [
    ...(services ? [{ action: { label: 'Add a service', onPress: onServices }, isDone: services.length > 0, sub: 'What you offer, how long it takes and what it costs', title: 'Services and prices' }] : []),
    ...(hours ? [{ action: { label: 'Set the hours', onPress: onHours }, isDone: hours.week.length > 0, sub: 'When customers can book you', title: 'Opening hours' }] : []),
    ...(spaces ? [{ action: { label: 'Add a space', onPress: onSpaces }, isDone: spaces.length > 0, sub: 'Where the animals stay, how many, and the price', title: 'Spaces and prices' }] : []),
  ]
  if (steps.every(({ isDone }) => isDone)) return null
  return (
    <>
      <Heading>Get ready for customers</Heading>
      <Steps steps={steps} />
    </>
  )
}

const styles = StyleSheet.create({
  mark: { alignItems: 'center', backgroundColor: colors.surfaceLight, borderRadius: 14, height: 28, justifyContent: 'center', width: 28 },
  markDone: { backgroundColor: colors.success },
  markNext: { backgroundColor: colors.warningSoft },
  picture: { borderRadius: 18, height: 170, width: '100%' },
  step: { gap: 10, paddingVertical: 6 },
})
