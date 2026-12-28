import { useState } from 'react'
import { partnerServices, serviceNames } from '@shared/contracts/partners'
import type { PartnerService } from '@shared/contracts/partners'
import { Check } from 'lucide-react-native'
import { Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import { kinds } from '../auth/kinds'
import { colors, fs, shadow } from '../theme'
import { Button, Link, Page, Text } from '../ui'
import { canChoose } from './model'
import type { MyService } from './model'
import { StepBar } from './StepBar'

const taken = { approved: 'Approved', pending: 'Under review', running: 'Running' } as Record<string, string>

/** Step 2: every service the partner wants to serve. More than one can be on. */
export function ServicesStep({ mine, onNext, onBack, onLogout }: {
  mine: readonly MyService[]
  onNext: (services: PartnerService[]) => void
  onBack?: (() => void) | undefined
  onLogout: () => void
}) {
  const [chosen, setChosen] = useState<readonly PartnerService[]>([])
  const toggle = (service: PartnerService) =>
    setChosen((now) => (now.includes(service) ? now.filter((one) => one !== service) : [...now, service]))

  return (
    <Page
      plain
      bar={
        <Button
          disabled={chosen.length === 0}
          label={chosen.length === 0 ? 'Choose a service' : `Continue with ${chosen.length === 1 ? '1 service' : `${chosen.length} services`}`}
          onPress={() => onNext(partnerServices.filter((service) => chosen.includes(service)))}
        />
      }
      onBack={onBack}
      title="Your services"
    >
      <StepBar at={2} />
      <Text tone="muted">What do you want to serve? Choose one or more. You can add more later.</Text>
      <View style={styles.cards}>
        {partnerServices.map((service) => {
          const { examples, Icon } = kinds[service]
          const isFree = canChoose(mine, service)
          const isOn = chosen.includes(service)
          const state = mine.find((one) => one.service === service)?.state ?? ''
          return (
            <Pressable
              accessibilityLabel={`${serviceNames[service]}${isFree ? '' : `, ${taken[state] ?? ''}`}`}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isOn, disabled: !isFree }}
              disabled={!isFree}
              key={service}
              onPress={() => toggle(service)}
              style={({ pressed }) => [styles.card, isOn && styles.cardOn, (pressed || !isFree) && styles.faded]}
            >
              <View style={styles.top}>
                <View style={[styles.icon, isOn && styles.iconOn]}>
                  <Icon color={isOn ? colors.white : colors.accent} size={20} />
                </View>
                {isFree && <View style={[styles.tick, isOn && styles.tickOn]}>{isOn && <Check color={colors.white} size={13} strokeWidth={3} />}</View>}
              </View>
              <NativeText numberOfLines={2} style={styles.name}>{serviceNames[service]}</NativeText>
              <NativeText numberOfLines={2} style={styles.examples}>{isFree ? examples : (taken[state] ?? '')}</NativeText>
            </Pressable>
          )
        })}
      </View>
      {!onBack && <Link danger label="Log out" onPress={onLogout} />}
    </Page>
  )
}

const styles = StyleSheet.create({
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 18, borderWidth: 1.5, flexBasis: '45%', flexGrow: 1, gap: 6, padding: 12, ...shadow },
  cardOn: { backgroundColor: colors.soft, borderColor: colors.accent },
  faded: { opacity: 0.55 },
  top: { flexDirection: 'row', justifyContent: 'space-between' },
  icon: { alignItems: 'center', backgroundColor: colors.soft, borderRadius: 19, height: 38, justifyContent: 'center', width: 38 },
  iconOn: { backgroundColor: colors.primary },
  tick: { alignItems: 'center', borderColor: colors.border, borderRadius: 11, borderWidth: 2, height: 22, justifyContent: 'center', width: 22 },
  tickOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  name: { color: colors.text, fontSize: fs.card, fontWeight: '700', lineHeight: 18 },
  examples: { color: colors.textSecondary, fontSize: fs.label, lineHeight: 15 },
})
