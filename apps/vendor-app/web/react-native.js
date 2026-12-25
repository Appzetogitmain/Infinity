/* react-native for the browser: react-native-web, plus what it leaves out. */
import { NativeModules as BrowserModules, useWindowDimensions as useBrowserDimensions } from 'react-native-web'
import chime from '../src/assets/order_chime.wav'

export * from 'react-native-web'

/** The app is as wide as its phone-sized frame in index.html, not the whole browser window. */
export function useWindowDimensions() {
  const size = useBrowserDimensions()
  return { ...size, width: Math.min(size.width, 430) }
}

/** react-native-web's Alert does nothing, so use the browser's own boxes. */
export const Alert = {
  alert(title, message, buttons = []) {
    const text = [title, message].filter(Boolean).join('\n\n')
    const action = buttons.find((button) => button.style !== 'cancel')
    if (buttons.length < 2) {
      window.alert(text)
      action?.onPress?.()
      return
    }
    if (window.confirm(text)) action?.onPress?.()
    else buttons.find((button) => button.style === 'cancel')?.onPress?.()
  },
}

let ringing

/** Does in the browser what OrderSoundPackage.kt does on Android: the sound of a new order, over and over. */
const OrderSound = {
  play(url) {
    OrderSound.stop()
    const audio = new Audio(url ?? chime)
    audio.loop = true
    // A sound that cannot be loaded gives way to the one that came with the app.
    audio.onerror = () => {
      if (ringing === audio && url) OrderSound.play(null)
    }
    ringing = audio
    // The browser refuses until the page has been tapped once.
    audio.play().catch(() => {})
  },
  stop() {
    ringing?.pause()
    ringing = undefined
  },
}

export const NativeModules = { ...BrowserModules, OrderSound }

/** There are no native modules in a browser, so voice search and the like are off. */
export const TurboModuleRegistry = { get: () => null }

/** The browser asks for permissions itself. */
export const PermissionsAndroid = {
  PERMISSIONS: {},
  request: async () => 'granted',
  requestMultiple: async () => ({}),
}
