/** Calls are a native package, so they cannot run in a browser. */
export const createAgoraRtcEngine = () => {
  throw new Error('Calls work only on a phone.')
}
export const RtcSurfaceView = () => null
export const ChannelProfileType = {}
export const ClientRoleType = {}
