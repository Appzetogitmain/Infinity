/* The map for the browser: a map needs native code, so its place stays empty. */
import { useImperativeHandle } from 'react'
import { View } from 'react-native-web'

export function Map({ style }) {
  return <View style={style} />
}

export function Camera({ ref }) {
  useImperativeHandle(ref, () => ({ flyTo() {} }))
  return null
}

export const UserLocation = () => null
