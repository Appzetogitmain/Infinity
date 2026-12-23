import { StatusBar, StyleSheet } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { Screen, Text } from '@shared/mobile-ui'
import { HealthCard } from '@shared/mobile-ui/HealthCard'
import { colors } from '@shared/tokens'
import { api } from './src/api'

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <SafeAreaView style={styles.root}>
        <Screen>
          <Text size="title">Infinity Customer</Text>
          <HealthCard api={api} />
        </Screen>
      </SafeAreaView>
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: colors.background } })
