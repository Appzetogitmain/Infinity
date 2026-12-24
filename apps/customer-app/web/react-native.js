/* react-native for the browser: react-native-web, plus what it leaves out. */
import { useWindowDimensions as useBrowserDimensions } from 'react-native-web'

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

/** There are no native modules in a browser, so voice search and the like are off. */
export const TurboModuleRegistry = { get: () => null }

/** The browser asks for permissions itself. */
export const PermissionsAndroid = {
  PERMISSIONS: {},
  request: async () => 'granted',
  requestMultiple: async () => ({}),
}
