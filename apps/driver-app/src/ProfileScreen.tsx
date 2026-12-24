/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { vehicleArt } from './NightDrive'
import { showPhone } from './auth'
import type { Driver } from './auth'
import { icons } from './modules/mobility/icons'
import { serviceNames } from './modules/mobility/model'
import { useTaxi } from './modules/mobility/store'
import { vehicleOf } from './modules/mobility/vehicles'
import { Entry } from './parts'
import { Appear, Card, Header, Icon, Label, Plate, Row, color } from './ui'

export function ProfileScreen({
  driver,
  online,
  onLogout,
}: {
  driver: Driver
  online: boolean
  onLogout: () => void
}) {
  const { open } = useTaxi()
  const { name, phone, services } = driver
  const vehicle = vehicleOf(driver.vehicleType)
  const askLogout = () =>
    Alert.alert(
      'Log out?',
      online ? 'You will go offline and stop receiving rides.' : 'You will need an OTP to log in again.',
      [
        { style: 'cancel', text: 'Cancel' },
        { onPress: onLogout, style: 'destructive', text: 'Log out' },
      ],
      { cancelable: true }
    )

  return (
    <View style={styles.page}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Header title="My profile">
          <View style={styles.person}>
            <View style={styles.avatar}>
              <Text allowFontScaling={false} style={styles.initial}>
                {name.charAt(0).toUpperCase()}
              </Text>
            </View>
            <Label style={styles.name}>{name}</Label>
            <View style={styles.approved}>
              <Image source={require('./images/shield.png')} style={styles.shield} />
              <Label style={styles.approvedText}>Approved driver</Label>
            </View>
          </View>
        </Header>

        <View style={styles.content}>
          <Appear>
            <Card>
              <View style={styles.vehicle}>
                <Image resizeMode="contain" source={vehicleArt[vehicle.id]} style={styles.vehicleArt} />
                <View style={styles.fill}>
                  <Label style={styles.model}>{driver.vehicleModel || vehicle.label}</Label>
                  <Plate number={driver.vehicleNumber} />
                </View>
              </View>
            </Card>
          </Appear>
          <Appear delay={90}>
            <Card title="Account">
              <Row
                icon={require('./images/phone.png')}
                label="Mobile number"
                value={`+91 ${showPhone(phone)}`}
              />
              <Row icon={require('./images/car.png')} label="Vehicle type" value={vehicle.label} />
              <Row
                icon={icons.route}
                label="You can take"
                value={services.map((service) => serviceNames[service]).join(', ') || 'Nothing yet. Ask our team.'}
              />
            </Card>
          </Appear>
          <Entry icon={icons.shield} onPress={() => open({ name: 'safety' })} text="Emergency help and people you trust" title="Safety" />
          <Entry icon={icons.headset} onPress={() => open({ name: 'help' })} text="Write to our team" title="Help" />
          <Entry icon={icons.gift} onPress={() => open({ name: 'invite' })} text="Bring another driver" title="Invite a driver" />
          <Appear delay={180}>
            <Pressable
              accessibilityRole="button"
              onPress={askLogout}
              style={({ pressed }) => [styles.logout, pressed && styles.pressed]}
            >
              <Icon size={20} source={require('./images/logout.png')} tint={color.error} />
              <Label style={styles.logoutText}>Log out</Label>
            </Pressable>
          </Appear>
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { backgroundColor: color.page, flex: 1 },
  scroll: { paddingBottom: 36 },
  person: { alignItems: 'center', gap: 6, paddingTop: 6 },
  avatar: {
    alignItems: 'center',
    backgroundColor: color.yellow,
    borderColor: color.white,
    borderRadius: 46,
    borderWidth: 4,
    boxShadow: '0px 0px 0px 9px #FFFFFF1F, 0px 0px 0px 20px #FFFFFF12',
    height: 92,
    justifyContent: 'center',
    marginBottom: 18,
    marginTop: 14,
    width: 92,
  },
  initial: { color: color.text, fontSize: 40, fontWeight: '900' },
  name: { color: color.white, fontSize: 25, fontWeight: '800' },
  approved: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF24',
    borderRadius: 16,
    flexDirection: 'row',
    gap: 6,
    height: 32,
    paddingHorizontal: 12,
  },
  shield: { height: 17, width: 17 },
  approvedText: { color: color.white, fontSize: 13, fontWeight: '700' },

  content: { gap: 14, padding: 16 },
  vehicle: { alignItems: 'center', flexDirection: 'row', gap: 16 },
  vehicleArt: { height: 74, width: 94 },
  model: { color: color.text, fontSize: 18, fontWeight: '800', marginBottom: 8 },
  logout: {
    alignItems: 'center',
    backgroundColor: '#FDE9EE',
    borderRadius: 18,
    flexDirection: 'row',
    gap: 9,
    height: 56,
    justifyContent: 'center',
  },
  pressed: { opacity: 0.7 },
  logoutText: { color: color.error, fontSize: 16.5, fontWeight: '700' },
})
