import { Component, Suspense, createElement, memo, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { BackHandler, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { color } from '../../../../ui'
import LogoLoader, { HomeSkeleton } from '../web-app/components/common/LogoLoader'
import { CartProvider } from '../web-app/context/CartContext'
import { CityProvider } from '../web-app/context/CityContext'
import { LanguageProvider } from '../web-app/context/LanguageContext'
import { SocketProvider } from '../web-app/context/SocketContext'
import BottomNav from '../web-app/modules/user/components/layout/BottomNav'
import { activeHost, Page } from './host'
import { currentStack, go, subscribe } from './navigate'
import type { Entry } from './navigate'
import { ThemeProvider } from './overrides/ThemeContext'
import { closePopup } from './popups'
import { RouteContext } from './router'
import { loadPage, matchRoute } from './routes'
import { ToastHost } from './toast'

/** One page that breaks does not take the others with it. */
class Catch extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override componentDidCatch(error: Error) {
    console.error('[home-services page]', error.message, error.stack?.split('\n').slice(0, 5).join('\n'))
  }
  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <View style={styles.center}>
        <Text>Something went wrong on this page.</Text>
        <Pressable accessibilityRole="button" onPress={() => this.setState({ failed: false })}>
          <Text style={{ color: color.brand, fontWeight: '700' }}>Try again</Text>
        </Pressable>
      </View>
    )
  }
}


const catalogue = new Set(['Home', 'Categories', 'Category', 'Service', 'Interior', 'InteriorSub', 'InteriorAll'])

/** What a page shows until it is read and drawn: grey shapes, and on a main page the bar at once. */
const Waiting = ({ page }: { page: string | undefined }) => (
  <>
    {page === 'Home' ? <HomeSkeleton /> : <LogoLoader />}
    {(page === 'Home' || page === 'MyBookings' || page === 'Account') && <BottomNav />}
  </>
)

/** `isSeen`: the page right under one that opens and closes over it, such as Notifications. */
const Screen = memo(function Screen({ entry, isFront, isSeen }: { entry: Entry; isFront: boolean; isSeen: boolean }) {
  const { width } = useWindowDimensions()
  const { route, params: match } = matchRoute(entry.params.path)
  const value = useMemo(() => ({ key: entry.params.path, match, params: entry.params }), [entry.params]) // eslint-disable-line react-hooks/exhaustive-deps -- match comes from the path
  // The empty page answers the tap at once, its content follows.
  const [isReady, setReady] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 0)
    return () => clearTimeout(timer)
  }, [])
  // Coming back to a page starts it afresh, as in the browser, so it shows what changed meanwhile.
  // The catalogue does not change so fast: there the customer goes on where they were.
  const isKept = catalogue.has(route.page ?? '')
  const [visit, setVisit] = useState({ count: 0, isFront })
  if (visit.isFront !== isFront) setVisit({ count: visit.count + (isFront && !isKept ? 1 : 0), isFront })
  const target = route.to
  useEffect(() => {
    if (target && isFront) go(target, { replace: true, state: entry.params.state })
  }, [target, isFront, entry.params.state])

  if (route.isOwn && route.page) {
    // Not kept under another page: it listens to the back button while it is there.
    return (
      <View style={[StyleSheet.absoluteFill, !isFront && styles.under]}>
        {isFront && <Catch><Suspense fallback={null}>{createElement(loadPage(route.page), { from: { x: width - 60, y: 60 } })}</Suspense></Catch>}
      </View>
    )
  }
  return (
    <View aria-hidden={!isFront} style={[StyleSheet.absoluteFill, styles.page, !isFront && (isSeen ? styles.behind : styles.under)]}>
      <RouteContext.Provider value={value}>
        <Page focused={isFront}>
          <Catch>
            <Suspense fallback={<Waiting page={route.page} />}>{isReady && route.page && !target ? createElement(loadPage(route.page), { key: visit.count, ...route.props }) : <Waiting page={route.page} />}</Suspense>
          </Catch>
        </Page>
      </RouteContext.Provider>
    </View>
  )
})

const isOwnPage = (entry: Entry | undefined) => entry !== undefined && matchRoute(entry.params.path).route.isOwn === true

export function WebApp() {
  const stack = useSyncExternalStore(subscribe, currentStack)
  useEffect(() => {
    // The back button first closes what is open on the page, then the page.
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!closePopup(activeHost)) go(-1)
      return true
    })
    return () => button.remove()
  }, [])
  return (
    <ThemeProvider>
      <LanguageProvider>
        <SocketProvider>
          <CityProvider>
            <CartProvider>
              <View style={styles.fill}>
                {stack.slice(-6).map((entry, i, shown) => (
                  <Screen entry={entry} isFront={i === shown.length - 1} isSeen={i === shown.length - 2 && isOwnPage(shown.at(-1))} key={entry.key} />
                ))}
              </View>
              <ToastHost />
            </CartProvider>
          </CityProvider>
        </SocketProvider>
      </LanguageProvider>
    </ThemeProvider>
  )
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', flex: 1, gap: 12, justifyContent: 'center', minHeight: 300 },
  fill: { flex: 1 },
  page: { backgroundColor: '#FFFFFF' },
  /** Drawn, but not in use: without it the rest of Infinity shows through while the page over it closes. */
  behind: { pointerEvents: 'none' },
  /** Kept with its place in the scroll, but not drawn. */
  under: { opacity: 0, pointerEvents: 'none' },
})
