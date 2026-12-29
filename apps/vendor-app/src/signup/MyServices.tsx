import { useState } from 'react'
import { serviceNames } from '@shared/contracts/partners'
import type { PartnerService } from '@shared/contracts/partners'
import { ArrowRight, LogOut, Plus } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'
import { kinds } from '../auth/kinds'
import { colors } from '../theme'
import { Box, Button, Fill, Heading, Link, Page, Row, Sheet, Strong, Tag, Text } from '../ui'
import { canOpen, shownState } from './model'
import type { MyService, ServiceState } from './model'

const states: Record<ServiceState, readonly [string, 'neutral' | 'warning' | 'success' | 'danger']> = {
  approved: ['Approved', 'success'],
  draft: ['Not sent', 'neutral'],
  pending: ['Under review', 'warning'],
  rejected: ['Needs correction', 'danger'],
  running: ['Running', 'success'],
}

/** The partner's home between services: each one with where it stands, and a way to add another. */
export function MyServices({ mine, user, error, onOpen, onFix, onAdd, onRefresh, onLogout }: {
  mine: readonly MyService[]
  user: { phone: string; name: string }
  /** The last refresh failed. */
  error: string
  onOpen: (service: PartnerService) => void
  onFix: (service: PartnerService) => void
  onAdd: () => void
  onRefresh: () => Promise<unknown>
  onLogout: () => void
}) {
  const [isLeaving, setLeaving] = useState(false)
  const isWaiting = mine.some((entry) => shownState(entry) === 'pending')

  return (
    <Page
      plain
      onRefresh={onRefresh}
      overlay={
        isLeaving ? (
          <Sheet onClose={() => setLeaving(false)} title="Log out of this phone?">
            <Text tone="muted">New orders will not show on this phone until you log in again.</Text>
            <Button icon={LogOut} label="Log out" onPress={onLogout} tone="danger" />
            <Link label="Stay logged in" onPress={() => setLeaving(false)} />
          </Sheet>
        ) : undefined
      }
      title="My services"
    >
      {error !== '' && <Text size="caption" tone="danger">{error}</Text>}
      {isWaiting && (
        <Box>
          <Strong>Thank you, we have your documents</Strong>
          <Text tone="muted">Our team checks them and may call you on +91 {user.phone}. This page checks by itself.</Text>
        </Box>
      )}
      {mine.map((entry) => {
        const { service, application } = entry
        const state = shownState(entry)
        const { Icon } = kinds[service]
        const [label, tone] = states[state]
        return (
          <Box alert={state === 'rejected'} key={service}>
            <Row>
              <View style={styles.icon}>
                <Icon color={colors.accent} size={20} />
              </View>
              <Fill>
                <Strong>{serviceNames[service]}</Strong>
                {application ? <Text size="caption" tone="muted">{application.businessName}</Text> : null}
              </Fill>
              <Tag label={label} tone={tone} />
            </Row>
            {state === 'rejected' && <Text tone="danger">{application?.rejectionReason}</Text>}
            {state === 'approved' && !canOpen(entry) && (
              <Text size="caption" tone="muted">You are approved. {serviceNames[service]} opens in the app soon, and we will tell you.</Text>
            )}
            {canOpen(entry) && <Button icon={ArrowRight} label="Open" onPress={() => onOpen(service)} />}
            {state === 'rejected' && <Button label="Correct and send again" onPress={() => onFix(service)} />}
            {state === 'draft' && <Button label="Finish and send" onPress={() => onFix(service)} />}
          </Box>
        )
      })}
      <Button icon={Plus} label="Add more services" onPress={onAdd} tone="soft" />
      <Heading>Your login</Heading>
      <Box>
        <Text tone="muted">{user.name ? `${user.name} · ` : ''}+91 {user.phone}</Text>
        <Button icon={LogOut} label="Log out" onPress={() => setLeaving(true)} tone="soft" />
      </Box>
    </Page>
  )
}

const styles = StyleSheet.create({
  icon: { alignItems: 'center', backgroundColor: colors.soft, borderRadius: 14, height: 44, justifyContent: 'center', width: 44 },
})
