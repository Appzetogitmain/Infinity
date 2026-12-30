import { useEffect, useRef, useState } from 'react'
import { PermissionsAndroid, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { ChannelProfileType, ClientRoleType, createAgoraRtcEngine, RtcSurfaceView, type IRtcEngine } from 'react-native-agora'
import type { CallDto } from '../contracts/healthcare'
import { colors, spacing } from '../tokens'

/** Android asks the person. An iPhone asks by itself when the call starts. */
async function askPermissions(isVideo: boolean) {
  if (Platform.OS !== 'android') return true
  const { CAMERA, RECORD_AUDIO } = PermissionsAndroid.PERMISSIONS
  const answers = await PermissionsAndroid.requestMultiple(isVideo ? [RECORD_AUDIO, CAMERA] : [RECORD_AUDIO])
  return Object.values(answers).every((answer) => answer === 'granted')
}

/**
 * The video or audio call of an online consultation, for both apps. Nothing is recorded. It ends when somebody taps
 * "Leave" or when the time is over; joining again is possible until then.
 */
export function CallRoom({ call, title, waitingFor, onLeave }: { call: CallDto; title: string; waitingFor: string; onLeave: () => void }) {
  const isVideo = call.mode === 'video'
  const engine = useRef<IRtcEngine | undefined>(undefined)
  const [isReady, setReady] = useState(false)
  const [other, setOther] = useState<number>()
  const [problem, setProblem] = useState('')
  const [isMuted, setMuted] = useState(false)
  const [isCameraOff, setCameraOff] = useState(false)
  const [isLoud, setLoud] = useState(isVideo)

  const leave = useRef(onLeave)
  useEffect(() => {
    leave.current = onLeave
  }, [onLeave])

  useEffect(() => {
    let isGone = false
    let started: IRtcEngine | undefined
    const start = async () => {
      if (!(await askPermissions(isVideo))) return setProblem(`Allow the microphone${isVideo ? ' and camera' : ''} in the settings of your phone, then join again.`)
      // Left while the phone was asking.
      if (isGone) return
      started = createAgoraRtcEngine()
      started.initialize({ appId: call.appId, channelProfile: ChannelProfileType.ChannelProfileCommunication })
      started.registerEventHandler({
        onUserJoined: (_connection, uid) => setOther(uid),
        onUserOffline: () => setOther(undefined),
        onConnectionLost: () => setProblem('The connection was lost. Trying again…'),
        onRejoinChannelSuccess: () => setProblem(''),
      })
      if (isVideo) {
        started.enableVideo()
        started.startPreview()
      }
      const failed = started.joinChannel(call.token, call.channel, call.uid, {
        autoSubscribeAudio: true,
        autoSubscribeVideo: isVideo,
        clientRoleType: ClientRoleType.ClientRoleBroadcaster,
        publishCameraTrack: isVideo,
        publishMicrophoneTrack: true,
      })
      if (failed < 0) throw new Error(`Agora answered ${failed}`)
      started.setEnableSpeakerphone(isVideo)
      engine.current = started
      setReady(true)
    }
    start().catch(() => setProblem('The call could not start. Please leave and join again.'))
    const timer = setTimeout(() => leave.current(), Math.max(0, Date.parse(call.until) - Date.now()))
    return () => {
      isGone = true
      clearTimeout(timer)
      engine.current = undefined
      started?.leaveChannel()
      started?.release()
    }
  }, [call, isVideo])

  const button = (label: string, isOn: boolean, onPress: () => void) => (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: isOn }} disabled={!isReady} onPress={onPress} style={[styles.button, isOn && styles.on, !isReady && styles.off]}>
      <Text style={[styles.buttonText, isOn && styles.onText]}>{label}</Text>
    </Pressable>
  )
  const status = problem || (other === undefined ? `Waiting for ${waitingFor}` : isVideo ? '' : 'You can talk now')
  return (
    <View style={styles.page}>
      {isVideo && isReady && other !== undefined && <RtcSurfaceView canvas={{ uid: other }} style={StyleSheet.absoluteFill} />}
      {/* The number 0 is this phone. */}
      {isVideo && isReady && !isCameraOff && <RtcSurfaceView canvas={{ uid: 0 }} style={styles.me} zOrderMediaOverlay />}
      <View style={styles.top}>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        {status !== '' && <Text accessibilityLiveRegion="polite" style={styles.status}>{status}</Text>}
      </View>
      <View style={styles.bar}>
        {button(isMuted ? 'Unmute' : 'Mute', isMuted, () => { engine.current?.muteLocalAudioStream(!isMuted); setMuted(!isMuted) })}
        {isVideo && button(isCameraOff ? 'Camera on' : 'Camera off', isCameraOff, () => { engine.current?.muteLocalVideoStream(!isCameraOff); setCameraOff(!isCameraOff) })}
        {isVideo && button('Turn camera', false, () => { engine.current?.switchCamera() })}
        {!isVideo && button('Speaker', isLoud, () => { engine.current?.setEnableSpeakerphone(!isLoud); setLoud(!isLoud) })}
        <Pressable accessibilityRole="button" onPress={onLeave} style={[styles.button, styles.leave]}>
          <Text style={styles.buttonText}>Leave</Text>
        </Pressable>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  page: { backgroundColor: '#101828', flex: 1, justifyContent: 'space-between' },
  top: { backgroundColor: '#10182899', gap: spacing.sm, padding: spacing.lg, paddingTop: 48 },
  title: { color: '#FFFFFF', fontSize: 20, fontWeight: '700' },
  status: { color: '#FFFFFF', fontSize: 15 },
  me: { height: 160, position: 'absolute', right: 16, top: 130, width: 110 },
  bar: { backgroundColor: '#10182899', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, justifyContent: 'center', padding: spacing.lg, paddingBottom: 40 },
  button: { alignItems: 'center', backgroundColor: '#FFFFFF33', borderRadius: 24, justifyContent: 'center', minHeight: 48, paddingHorizontal: 16 },
  buttonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  on: { backgroundColor: '#FFFFFF' },
  onText: { color: '#101828' },
  off: { opacity: 0.5 },
  leave: { backgroundColor: colors.danger },
})
