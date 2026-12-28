import { useState } from 'react'
import { Linking, View } from 'react-native'
import { speciesNames } from '@shared/contracts/pet-care'
import type { Cover, LeadState, SharedDetails } from '@shared/contracts/pet-care/insurance'
import { showDay } from './model'
import { Btn, Line, Words, box, icons, text } from './parts'

export const leadWords: Record<LeadState, { label: string; tone: 'live' | 'done' | 'off' }> = {
  sent: { label: 'Sent', tone: 'live' }, received: { label: 'Received', tone: 'live' }, contacted: { label: 'Contacted', tone: 'live' }, closed: { label: 'Closed', tone: 'done' },
  withdrawn: { label: 'Withdrawn', tone: 'off' },
}

/** A partner may give a mobile number or a toll-free one, which works only without +91. */
export function dialOf(digits: string) {
  if (/^[6-9]\d{9}$/.test(digits)) return `tel:+91${digits}`
  return /^91[6-9]\d{9}$/.test(digits) ? `tel:+${digits}` : `tel:${digits}`
}

/** The partner answers questions about a policy or a claim, never this app. */
export function Contacts({ name, contact: { supportPhone, claimsPhone, claimsEmail, website } }: { name: string; contact: Pick<Cover, 'supportPhone' | 'claimsPhone' | 'claimsEmail' | 'website'> }) {
  const [problem, setProblem] = useState('')
  const open = (url: string) => {
    setProblem('')
    void Linking.openURL(url).catch(() => setProblem('This phone cannot open it.'))
  }
  return (
    <View style={box.card}>
      <Words style={text.strong}>Contact {name}</Words>
      <Words>They answer all questions about a policy, a price or a claim.</Words>
      <Btn icon={icons.phone} label={`Call ${supportPhone}`} onPress={() => open(dialOf(supportPhone))} tone="plain" />
      {claimsPhone !== '' && <Btn icon={icons.phone} label={`Claims: ${claimsPhone}`} onPress={() => open(dialOf(claimsPhone))} tone="plain" />}
      {claimsEmail !== '' && <Btn label="Email about a claim" onPress={() => open(`mailto:${claimsEmail}`)} tone="plain" />}
      {claimsEmail !== '' && <Words style={text.small}>{claimsEmail}</Words>}
      {website !== '' && <Btn label="Open their website" onPress={() => open(website)} tone="plain" />}
      {problem !== '' && <Words style={text.error}>{problem}</Words>}
    </View>
  )
}

const sexWords: Record<SharedDetails['sex'], string> = { male: 'Male', female: 'Female', unknown: 'Not sure' }
/** Every single value that goes to the partner. */
export const Shared = ({ title, details }: { title: string; details: SharedDetails }) => (
  <View style={box.card}>
    <Words style={text.strong}>{title}</Words>
    <Line name="Pet" value={details.petName} />
    <Line name="Animal" value={speciesNames[details.species]} />
    <Line name="Breed" value={details.breed || 'Not written'} />
    <Line name="Born" value={details.birthDate ? showDay(details.birthDate) : 'Not written'} />
    <Line name="Sex" value={sexWords[details.sex]} />
    <Line name="Your name" value={details.ownerName || 'Not written'} />
    <Line name="Your phone" value={details.ownerPhone} />
    <Words style={text.small}>Health records are not shared.</Words>
  </View>
)
