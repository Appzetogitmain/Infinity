/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { vehiclePhoto } from './Vehicles'
import { showPhone } from './auth'
import type { Driver } from './auth'
import { drawnVehicle, modeOfService } from './mode'
import type { Mode } from './mode'
import { icons } from './modules/mobility/icons'
import { serviceNames } from './modules/mobility/model'
import { useTaxi } from './modules/mobility/store'
import { vehicleOf } from './modules/mobility/vehicles'
import { Entry } from './parts'
import { Appear, Card, Header, Icon, Label, Plate, Row, color } from './ui'

export function ProfileScreen({
  driver,
  mode,
  online,
  onDeliveryHelp,
  onLogout,
  onServices,
}: {
  driver: Driver
  mode: Mode
  online: boolean
  onDeliveryHelp: () => void
  onLogout: () => void
  onServices: () => void
}) {
  const { open } = useTaxi()
  const insets = useSafeAreaInsets()
  const { name, phone, services } = driver
  const vehicle = vehicleOf(driver.vehicleType)
  const isRides = mode === 'rides'
  const mine = services.filter((service) => modeOfService(service) === mode).map((service) => serviceNames[service])
  const work = isRides ? mine : [...driver.deliveries.map((job) => ({ food: 'Food', grocery: 'Grocery', beauty: 'Beauty', laundry: 'Laundry' })[job]), ...mine]
  const askLogout = () =>
    Alert.alert(
      'Log out?',
      online ? 'You will go offline and stop receiving rides and deliveries.' : 'You will need an OTP to log in again.',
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
            <View style={styles.who}>
              <Label style={styles.name}>{name}</Label>
              <View style={styles.approved}>
                <Icon size={17} source={icons.shield} tint={color.success} />
                <Label style={styles.approvedText}>Approved driver</Label>
              </View>
            </View>
          </View>
        </Header>

        <View style={styles.content}>
          <Appear>
            <Card>
              <View style={styles.vehicle}>
                <Image resizeMode="contain" source={vehiclePhoto[drawnVehicle(mode, vehicle.id)]} style={styles.vehicleArt} />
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
                value={work.join(', ') || 'Nothing switched on'}
              />
            </Card>
          </Appear>
          <Entry icon={icons.route} onPress={onServices} text="Choose the rides and deliveries you take" title="My services" />
          <Entry icon={icons.shield} onPress={() => open({ name: 'safety' })} text="Emergency help and people you trust" title="Safety" />
          <Entry icon={icons.headset} onPress={() => open({ name: 'help' })} text="Write to our team" title="Help" />
          {isRides ? (
            <Entry icon={icons.gift} onPress={() => open({ name: 'invite' })} text="Bring another driver" title="Invite a driver" />
          ) : (
            <Entry icon={icons.chat} onPress={onDeliveryHelp} text="What you asked about your orders" title="Order help requests" />
          )}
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
      {/* Keeps the clock and battery readable when white cards scroll below them. */}
      <View pointerEvents="none" style={[styles.statusBar, { height: insets.top }]} />
    </View>
  )
}

const styles = StyleSheet.create({
  statusBar: { backgroundColor: `${color.page}E6`, left: 0, position: 'absolute', right: 0, top: 0 },
  fill: { flex: 1 },
  page: { backgroundColor: color.page, flex: 1 },
  scroll: { paddingBottom: 36 },
  person: { alignItems: 'center', flexDirection: 'row', gap: 16, paddingTop: 6 },
  avatar: {
    alignItems: 'center',
    backgroundColor: color.yellow,
    borderColor: color.white,
    borderRadius: 36,
    borderWidth: 3,
    boxShadow: '0px 5px 16px #3D30002E',
    height: 72,
    justifyContent: 'center',
    width: 72,
  },
  initial: { color: color.text, fontSize: 28, fontWeight: '700' },
  who: { alignItems: 'flex-start', flex: 1, gap: 6 },
  name: { color: color.text, fontSize: 20, fontWeight: '700' },
  approved: {
    alignItems: 'center',
    backgroundColor: '#E0F4EA',
    borderRadius: 14,
    flexDirection: 'row',
    gap: 5,
    height: 28,
    paddingHorizontal: 10,
  },
  approvedText: { color: color.success, fontSize: 13, fontWeight: '600' },

  content: { gap: 14, padding: 16 },
  vehicle: { alignItems: 'center', flexDirection: 'row', gap: 16 },
  vehicleArt: { height: 96, width: 132 },
  model: { color: color.text, fontSize: 17, fontWeight: '700', marginBottom: 8 },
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
  logoutText: { color: color.error, fontSize: 16.5, fontWeight: '600' },
})
