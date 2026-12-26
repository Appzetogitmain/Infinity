import { useCallback, useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { z } from 'zod'
import { venueSchema, venueTypeNames, venueTypes } from '@shared/contracts/fitness'
import type { VenueDto, VenueType } from '@shared/contracts/fitness'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { Appear, Icon, Label } from '../../ui'
import { BookingCard } from './Bookings'
import { splitBookings } from './model'
import { Body, box, Chip, Chips, Failed, Header, icons, Notice, Photo, Press, SearchBox, SectionHead, Skeletons, text, v, Words } from './parts'
import { useFitness } from './store'

const listSchema = z.array(venueSchema)

/** The first page: search, what comes next for the customer, and the gyms and studios near them. */
export function Browse() {
  const { bookings, onClose, open, place, tabSpace } = useFitness()
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [type, setType] = useState<VenueType>()
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 350)
    return () => clearTimeout(timer)
  }, [query])

  const near = place ? `&latitude=${place.latitude}&longitude=${place.longitude}` : ''
  const path = `/fitness/venues?search=${encodeURIComponent(search)}${type ? `&venueType=${type}` : ''}${near}`
  const load = useCallback(() => api(path, listSchema), [path])
  const { data, error, isLoading, reload } = useLoad(load, 0, path)
  const next = splitBookings(bookings.data ?? []).upcoming[0]

  return (
    <>
      <Header onBack={onClose} title="Fitness & Sports" />
      <Body space={tabSpace}>
        <SearchBox editable label="Search gyms, studios and classes" onChange={setQuery} value={query} />
        <Chips>
          <Chip label="All" on={!type} onPress={() => setType(undefined)} />
          {venueTypes.map((id) => (
            <Chip key={id} label={venueTypeNames[id]} on={type === id} onPress={() => setType(id)} />
          ))}
        </Chips>
        {next && search === '' && (
          <View>
            <SectionHead icon={icons.clock} title="Coming up" />
            <BookingCard booking={next} />
          </View>
        )}
        <SectionHead icon={icons.pin} title={place ? 'Near you' : 'Gyms and studios'} />
        {isLoading ? (
          <Skeletons height={220} />
        ) : error && !data ? (
          <Failed error={error} onRetry={() => void reload()} />
        ) : data?.length ? (
          data.map((venue, i) => (
            <Appear delay={Math.min(i, 5) * 40} key={venue.id}>
              <VenueCard onPress={() => open({ id: venue.id, name: 'venue' })} venue={venue} />
            </Appear>
          ))
        ) : (
          <Notice body={search || type ? 'Try another word or type.' : 'New places are joining. Please check again soon.'} title="No gyms found here" />
        )}
      </Body>
    </>
  )
}

function VenueCard({ venue, onPress }: { venue: VenueDto; onPress: () => void }) {
  return (
    <Press accessibilityLabel={venue.name} onPress={onPress} style={[box.card, styles.card]}>
      <Photo style={styles.photo} uri={venue.image} />
      <View style={styles.words}>
        <View style={box.between}>
          <Label adjustsFontSizeToFit={false} style={[text.strong, styles.name]}>{venue.name}</Label>
          {venue.ratingCount > 0 && (
            <View style={styles.rating}>
              <Icon size={12} source={icons.star} tint={v.star} />
              <Label style={text.strong}>{venue.rating.toFixed(1)}</Label>
            </View>
          )}
        </View>
        <Words>
          {[venueTypeNames[venue.venueType], venue.area || venue.city, venue.distanceKm === null ? '' : `${venue.distanceKm} km`].filter(Boolean).join(' · ')}
        </Words>
        <Label style={styles.price}>
          {[venue.fromPaise === null ? '' : `From ${rupees(venue.fromPaise)} a month`, venue.dayPassPaise ? `Day pass ${rupees(venue.dayPassPaise)}` : ''].filter(Boolean).join(' · ') || 'Group classes'}
        </Label>
      </View>
    </Press>
  )
}

const styles = StyleSheet.create({
  card: { gap: 0, overflow: 'hidden', padding: 0 },
  photo: { height: 150, width: '100%' },
  words: { gap: 4, padding: 14 },
  name: { flex: 1, fontSize: 16 },
  rating: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  price: { color: v.dark, fontSize: 13, fontWeight: '700' },
})
