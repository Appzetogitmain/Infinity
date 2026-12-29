import { StyleSheet } from 'react-native-web'

/** The player is a native package. The browser has its own. */
export default ({ source, style, resizeMode, repeat, muted, paused, controls, poster }) => (
  <video autoPlay={!paused} controls={controls} loop={repeat} muted={muted} playsInline poster={poster?.source?.uri} src={source?.uri} style={{ ...StyleSheet.flatten(style), objectFit: resizeMode }} />
)
export const ViewType = { TEXTURE: 0 }
