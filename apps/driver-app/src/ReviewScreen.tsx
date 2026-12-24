/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect } from 'react'
import {
  Animated,
  Easing,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useAnimatedValue,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Driver } from './auth'
import { Appear, Button, Card, Icon, Label, color } from './ui'

const stages = [
  { title: 'Application complete', text: 'We have your details.' },
  { title: 'Our team is checking', text: 'Your licence, vehicle and insurance.' },
  { title: 'Start driving', text: 'Go online and receive rides near you.' },
]
const NOW = 1

/** The driver has applied and waits for our team, or was refused. */
export function ReviewScreen({
  driver: { name, rejectionReason, status },
  onChange,
  onLogout,
}: {
  driver: Driver
  onChange: () => void
  onLogout: () => void
}) {
  const isRefused = status === 'rejected'
  const insets = useSafeAreaInsets()
  const pulse = useAnimatedValue(0)
  useEffect(() => {
    const waves = Animated.loop(
      Animated.timing(pulse, {
        duration: 2400,
        easing: Easing.out(Easing.quad),
        toValue: 1,
        useNativeDriver: true,
      })
    )
    waves.start()
    return () => waves.stop()
  }, [pulse])

  return (
    <View style={styles.page}>
      <Image source={require('./images/night.jpg')} style={styles.background} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 20, paddingTop: insets.top + 20 },
        ]}
      >
        <View style={styles.hero}>
          <View style={styles.signal}>
            <Animated.View
              style={[
                styles.wave,
                {
                  opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
                  transform: [
                    { scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.6] }) },
                  ],
                },
              ]}
            />
            <View style={styles.disc}>
              <Image source={require('./images/hourglass.png')} style={styles.art} />
            </View>
          </View>
          <Label accessibilityRole="header" style={styles.title}>
            {isRefused ? 'Please check again' : 'Almost there'}, {name.split(' ')[0]}!
          </Label>
          <Text style={styles.subtitle}>{isRefused ? 'We could not approve you yet' : 'Your account is under review'}</Text>
        </View>

        {isRefused && (
          <Appear delay={150}>
            <Card title="What our team says">
              <Text style={styles.text}>{rejectionReason}</Text>
              <Button label="Change my details" onPress={onChange} />
            </Card>
          </Appear>
        )}
        {!isRefused && (
          <Appear delay={150}>
            <Card>
              {stages.map(({ title, text }, i) => (
                <View key={title} style={styles.stage}>
                  <View style={styles.rail}>
                    <View style={[styles.dot, i < NOW && styles.dotDone, i === NOW && styles.dotNow]}>
                      {i < NOW ? (
                        <Icon size={14} source={require('./images/check.png')} tint={color.white} />
                      ) : (
                        <Text style={[styles.number, i === NOW && styles.numberNow]}>{i + 1}</Text>
                      )}
                    </View>
                    {i < stages.length - 1 && (
                      <View style={[styles.line, i < NOW && styles.lineDone]} />
                    )}
                  </View>
                  <View style={styles.stageText}>
                    <Text style={[styles.stageTitle, i > NOW && styles.later]}>{title}</Text>
                    <Text style={styles.text}>{text}</Text>
                  </View>
                </View>
              ))}
            </Card>
          </Appear>
        )}

        <Pressable
          accessibilityRole="button"
          hitSlop={10}
          onPress={onLogout}
          style={({ pressed }) => [styles.logout, pressed && styles.pressed]}
        >
          <Icon size={18} source={require('./images/logout.png')} tint={color.white} />
          <Label style={styles.logoutText}>Log out</Label>
        </Pressable>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  page: { backgroundColor: color.night, flex: 1 },
  background: { height: '100%', position: 'absolute', width: '100%' },
  content: { flexGrow: 1, gap: 14, paddingHorizontal: 16 },
  hero: { alignItems: 'center', flexGrow: 1, justifyContent: 'center', paddingBottom: 14 },
  signal: { alignItems: 'center', height: 190, justifyContent: 'center', width: 190 },
  wave: {
    backgroundColor: '#FFC21A',
    borderRadius: 66,
    height: 132,
    position: 'absolute',
    width: 132,
  },
  disc: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF1F',
    borderColor: '#FFFFFF47',
    borderRadius: 66,
    borderWidth: 1.2,
    height: 132,
    justifyContent: 'center',
    width: 132,
  },
  art: { height: 78, width: 78 },
  title: { color: color.white, fontSize: 27, fontWeight: '800' },
  subtitle: { color: '#E6DFC9', fontSize: 15, marginTop: 3 },

  stage: { flexDirection: 'row', gap: 14 },
  rail: { alignItems: 'center' },
  dot: {
    alignItems: 'center',
    backgroundColor: color.tint,
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  dotDone: { backgroundColor: color.success },
  dotNow: { backgroundColor: color.yellow, boxShadow: `0px 0px 0px 5px ${color.yellow}40` },
  number: { color: color.textMuted, fontSize: 13, fontWeight: '800' },
  numberNow: { color: color.text },
  line: { backgroundColor: color.line, borderRadius: 1, flex: 1, marginTop: 6, width: 2 },
  lineDone: { backgroundColor: color.success },
  stageText: { flex: 1, gap: 2, minHeight: 50 },
  stageTitle: { color: color.text, fontSize: 16, fontWeight: '800' },
  later: { color: color.textMuted },
  text: { color: color.textMuted, fontSize: 13.5, lineHeight: 19 },

  logout: {
    alignItems: 'center',
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 16,
  },
  pressed: { opacity: 0.6 },
  logoutText: { color: color.white, fontSize: 15, fontWeight: '700' },
})
