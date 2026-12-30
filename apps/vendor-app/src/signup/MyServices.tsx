import { useState } from 'react'
import { partnerServices, serviceNames } from '@shared/contracts/partners'
import type { PartnerService } from '@shared/contracts/partners'
import { ArrowRight, Clock, LogOut, Plus } from 'lucide-react-native'
import { Image, Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import { colors, fs } from '../theme'
import { Button, Fill, Link, Page, Sheet, Strong, Text } from '../ui'
import { canOpen, shownState } from './model'
import type { MyService, ServiceState } from './model'
import { pictures } from './pictures'

/** The words of a state, and the colour of its dot. */
const states: Record<ServiceState, readonly [string, string]> = {
  approved: ['Approved', colors.success],
  draft: ['Not sent yet', colors.textSecondary],
  pending: ['Under review', colors.warning],
  rejected: ['Needs correction', colors.danger],
  running: ['Running', colors.success],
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
  const others = partnerServices.filter((service) => !mine.some((entry) => entry.service === service))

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
        <View style={styles.waiting}>
          <Clock color={colors.warning} size={20} />
          <Fill>
            <Strong>We are checking your documents</Strong>
            <Text size="caption" tone="muted">We may call you on +91 {user.phone}. This page updates by itself.</Text>
          </Fill>
        </View>
      )}
      {mine.map((entry) => (
        <ServiceCard entry={entry} key={entry.service} onFix={onFix} onOpen={onOpen} />
      ))}
      {others.length > 0 && (
        <Pressable accessibilityLabel="Add more services" accessibilityRole="button" onPress={onAdd} style={({ pressed }) => [styles.add, pressed && styles.pressed]}>
          <View style={styles.stack}>
            {others.slice(0, 3).map((service, i) => (
              <Image key={service} source={pictures[service].tile} style={[styles.small, i > 0 && styles.overlap]} />
            ))}
          </View>
          <Fill>
            <Strong>Add more services</Strong>
            <Text size="caption" tone="muted">Same login, no second account</Text>
          </Fill>
          <Plus color={colors.primary} size={22} />
        </Pressable>
      )}
      <View style={styles.login}>
        <Fill>
          {user.name ? <Strong>{user.name}</Strong> : null}
          <Text size="caption" tone="muted">+91 {user.phone}</Text>
        </Fill>
        <Link danger label="Log out" onPress={() => setLeaving(true)} />
      </View>
    </Page>
  )
}

/** One business: its picture with the name on it. A business that can be opened opens with a tap anywhere on it. */
function ServiceCard({ entry, onOpen, onFix }: { entry: MyService; onOpen: (service: PartnerService) => void; onFix: (service: PartnerService) => void }) {
  const { service, application } = entry
  const state = shownState(entry)
  const isOpen = canOpen(entry)
  const [label, tint] = states[state]
  const name = serviceNames[service]
  const banner = (
    <View style={styles.banner}>
      <Image resizeMode="cover" source={pictures[service].wide} style={styles.picture} />
      <View style={styles.words}>
        <View>
          <NativeText maxFontSizeMultiplier={1.2} numberOfLines={2} style={styles.name}>{name}</NativeText>
          {application?.businessName ? (
            <NativeText maxFontSizeMultiplier={1.2} numberOfLines={2} style={styles.business}>{application.businessName}</NativeText>
          ) : null}
        </View>
        {isOpen && state !== 'pending' && state !== 'rejected' ? (
          <View style={styles.open}>
            <NativeText maxFontSizeMultiplier={1.2} style={styles.openText}>Open</NativeText>
            <ArrowRight color={colors.white} size={16} strokeWidth={2.5} />
          </View>
        ) : (
          <View style={styles.state}>
            <View style={[styles.dot, { backgroundColor: tint }]} />
            <NativeText maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.stateText, { color: tint }]}>{label}</NativeText>
          </View>
        )}
      </View>
    </View>
  )
  const note =
    state === 'rejected' ? (application?.rejectionReason ?? '')
    : state === 'approved' && !isOpen ? `You are approved. ${name} opens in the app soon, and we will tell you.`
    : state === 'pending' && isOpen ? 'You can fill in your business while we check.'
    : ''
  const action =
    state === 'rejected' ? 'Correct and send again'
    : state === 'draft' ? 'Finish and send'
    : state === 'pending' && isOpen ? 'Open'
    : ''

  return (
    <View style={styles.card}>
      {isOpen ? (
        <Pressable accessibilityLabel={`Open ${name}, ${label}`} accessibilityRole="button" onPress={() => onOpen(service)} style={({ pressed }) => pressed && styles.pressed}>
          {banner}
        </Pressable>
      ) : (
        banner
      )}
      {(note !== '' || action !== '') && (
        <View style={styles.foot}>
          {note !== '' && <Text tone={state === 'rejected' ? 'danger' : 'muted'}>{note}</Text>}
          {action !== '' && <Button label={action} onPress={() => (state === 'pending' ? onOpen : onFix)(service)} />}
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.8 },
  waiting: { alignItems: 'center', backgroundColor: colors.warningSoft, borderRadius: 16, flexDirection: 'row', gap: 12, padding: 14 },
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 20, borderWidth: 1, overflow: 'hidden' },
  banner: { minHeight: 148 },
  picture: { height: '100%', inset: 0, position: 'absolute', width: '100%' },
  words: { flex: 1, gap: 12, justifyContent: 'space-between', padding: 16, width: '56%' },
  name: { color: colors.text, fontSize: 19, fontWeight: '800', lineHeight: 24 },
  business: { color: colors.textSecondary, fontSize: fs.body, lineHeight: 18, marginTop: 3 },
  open: { alignItems: 'center', alignSelf: 'flex-start', backgroundColor: colors.deep, borderRadius: 18, flexDirection: 'row', gap: 6, height: 36, paddingLeft: 16, paddingRight: 12 },
  openText: { color: colors.white, fontSize: fs.card, fontWeight: '700' },
  state: { alignItems: 'center', alignSelf: 'flex-start', backgroundColor: colors.white, borderRadius: 14, flexDirection: 'row', gap: 7, height: 28, paddingHorizontal: 11 },
  dot: { borderRadius: 4, height: 8, width: 8 },
  stateText: { fontSize: fs.secondary, fontWeight: '700' },
  foot: { gap: 10, padding: 14 },
  add: { alignItems: 'center', borderColor: colors.border, borderRadius: 20, borderWidth: 1, flexDirection: 'row', gap: 12, padding: 14 },
  stack: { flexDirection: 'row' },
  small: { borderColor: colors.white, borderRadius: 20, borderWidth: 2, height: 40, width: 40 },
  overlap: { marginLeft: -14 },
  login: { alignItems: 'center', borderTopColor: colors.border, borderTopWidth: 1, flexDirection: 'row', gap: 12, marginTop: 8, paddingTop: 14 },
})
