import { useState } from 'react'
import { partnerServices, serviceNames } from '@shared/contracts/partners'
import type { PartnerService } from '@shared/contracts/partners'
import { Check } from 'lucide-react-native'
import { Image, Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import { kinds } from '../auth/kinds'
import { colors, fs } from '../theme'
import { Button, Link, Page, Text } from '../ui'
import { canChoose } from './model'
import type { MyService } from './model'
import { pictures } from './pictures'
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
      <View style={styles.intro}>
        <NativeText accessibilityRole="header" style={styles.question}>What do you offer?</NativeText>
        <Text tone="muted">Choose one or more. You can add others later.</Text>
      </View>
      <View style={styles.cards}>
        {partnerServices.map((service) => {
          const isFree = canChoose(mine, service)
          const isOn = chosen.includes(service)
          const state = mine.find((one) => one.service === service)?.state ?? ''
          return (
            <Pressable
              accessibilityLabel={`${serviceNames[service]}, ${isFree ? kinds[service].examples : (taken[state] ?? '')}`}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isOn, disabled: !isFree }}
              disabled={!isFree}
              key={service}
              onPress={() => toggle(service)}
              style={({ pressed }) => [styles.card, isOn && styles.cardOn, pressed && styles.pressed]}
            >
              <Image resizeMode="cover" source={pictures[service].tile} style={[styles.picture, !isFree && styles.faded]} />
              {isFree && <View style={[styles.tick, isOn && styles.tickOn]}>{isOn && <Check color={colors.white} size={15} strokeWidth={3} />}</View>}
              <View style={styles.words}>
                <NativeText maxFontSizeMultiplier={1.3} numberOfLines={2} style={styles.name}>{serviceNames[service]}</NativeText>
                <NativeText maxFontSizeMultiplier={1.3} numberOfLines={2} style={[styles.examples, !isFree && styles.taken, state === 'pending' && styles.waiting]}>
                  {isFree ? kinds[service].examples : (taken[state] ?? '')}
                </NativeText>
              </View>
            </Pressable>
          )
        })}
      </View>
      {!onBack && <Link danger label="Log out" onPress={onLogout} />}
    </Page>
  )
}

const styles = StyleSheet.create({
  intro: { gap: 4, paddingBottom: 4, paddingTop: 8 },
  question: { color: colors.text, fontSize: 24, fontWeight: '800', lineHeight: 30 },
  cards: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  // The border is always there, so nothing moves when a card is chosen.
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 18, borderWidth: 2, overflow: 'hidden', width: '48.3%' },
  cardOn: { borderColor: colors.primary },
  pressed: { opacity: 0.75 },
  picture: { aspectRatio: 1.5, height: undefined, width: '100%' },
  faded: { opacity: 0.45 },
  tick: {
    alignItems: 'center',
    backgroundColor: colors.white,
    borderColor: '#CBD5E1',
    borderRadius: 13,
    borderWidth: 2,
    height: 26,
    justifyContent: 'center',
    left: 8, // the pictures are empty there
    position: 'absolute',
    top: 8,
    width: 26,
  },
  tickOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  words: { gap: 2, paddingBottom: 12, paddingHorizontal: 12, paddingTop: 10 },
  name: { color: colors.text, fontSize: 15, fontWeight: '700', lineHeight: 20 },
  examples: { color: colors.textSecondary, fontSize: fs.secondary, lineHeight: 16 },
  taken: { color: colors.success, fontWeight: '600' },
  waiting: { color: colors.warning },
})
