/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useState } from 'react'
import { ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { DiningPlaceDto } from '@shared/contracts/food/dining'
import voice from '../../NativeVoice'
import { Icon, Label } from '../../ui'
import { usePlaces } from './Dining'
import { listen } from './feed'
import { distanceOf } from './model'
import { f, Failed, icons, Notice, Photo, Press, SkeletonList } from './parts'
import { useFood } from './store'
import { findPlaces, trending } from './tables'

/** How many places show before anything is typed. The page below has all of them. */
const NEAREST = 5

/** The search of Dining: the nearest places and the ones most talked about, and what fits once something is typed. */
export function DiningSearch({ isInFront }: { isInFront: boolean }) {
  const { top, bottom } = useSafeAreaInsets()
  const { back, open } = useFood()
  const [query, setQuery] = useState('')
  const { data, error, isLoading, reload } = usePlaces(isInFront)
  const typed = query.trim()
  const all = data ?? []
  const places = typed ? findPlaces(all, typed) : all.slice(0, NEAREST)
  const openPlace = (place: DiningPlaceDto) => open({ name: 'table', id: place.restaurant.id })
  const speak = async () => {
    const heard = await listen()
    if (heard) setQuery(heard)
  }

  return (
    <View style={[styles.page, { paddingTop: top }]}>
      <View style={styles.header}>
        <Press accessibilityLabel="Back" hitSlop={6} onPress={back} style={styles.back}>
          <View style={styles.left}>
            <Icon size={24} source={icons.chevron} tint={f.text} />
          </View>
        </Press>
        <View style={styles.box}>
          <TextInput
            accessibilityLabel="Search for restaurant"
            autoCorrect={false}
            autoFocus
            cursorColor={f.red}
            editable={isInFront}
            maxFontSizeMultiplier={1.2}
            maxLength={60}
            onChangeText={setQuery}
            placeholder="Search for restaurant"
            placeholderTextColor={f.muted}
            returnKeyType="search"
            style={styles.input}
            value={query}
          />
          {query !== '' ? (
            <Press accessibilityLabel="Clear search" hitSlop={10} onPress={() => setQuery('')}>
              <Icon size={18} source={icons.close} tint={f.sub} />
            </Press>
          ) : (
            voice && (
              <Press accessibilityLabel="Search by voice" hitSlop={10} onPress={() => void speak()}>
                <Icon size={21} source={require('../../images/mic.png')} tint={f.text} />
              </Press>
            )
          )}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: bottom + 32 }}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {isLoading ? (
          <SkeletonList heights={[64, 64, 64]} />
        ) : error && !data ? (
          <Failed error={error} onRetry={() => void reload()} />
        ) : !places.length ? (
          typed ? (
            <Notice action={{ label: 'Clear search', onPress: () => setQuery('') }} body="Try another name, area or food." icon={icons.search} title={`Nothing found for "${typed}"`} />
          ) : (
            <Notice body="Please check again soon." icon={icons.store} title="No restaurants take table bookings yet" />
          )
        ) : (
          <>
            <Title name="Dine-in restaurants" />
            <View style={styles.list}>
              {places.map((place) => (
                <Place key={place.restaurant.id} onPress={() => openPlace(place)} place={place} />
              ))}
            </View>
            {!typed && (
              <>
                <Title name="Trending around you" />
                <View style={styles.grid}>
                  {trending(all).map((place) => (
                    <View key={place.restaurant.id} style={styles.half}>
                      <Place isSmall onPress={() => openPlace(place)} place={place} />
                    </View>
                  ))}
                </View>
              </>
            )}
          </>
        )}
      </ScrollView>
    </View>
  )
}

const Title = ({ name }: { name: string }) => (
  <Label accessibilityRole="header" style={styles.title}>
    {name}
  </Label>
)

/** A photo with the name and the area beside it. `isSmall`: one of two in a row. */
function Place({ place: { restaurant: shop, dining }, isSmall = false, onPress }: { place: DiningPlaceDto; isSmall?: boolean; onPress: () => void }) {
  const area = shop.area || shop.city
  const about = isSmall || shop.distanceKm === null ? area : `${area} • ${distanceOf(shop.distanceKm)}`
  return (
    <Press accessibilityLabel={`${shop.name}, ${about}`} onPress={onPress} style={styles.place}>
      <Photo icon={icons.store} style={isSmall ? styles.photoSmall : styles.photo} uri={dining.coverImage || shop.coverImage} />
      <View style={styles.fill}>
        <Label adjustsFontSizeToFit={false} numberOfLines={2} style={[styles.name, isSmall && styles.nameSmall]}>
          {shop.name}
        </Label>
        <Label adjustsFontSizeToFit={false} style={styles.about}>
          {about}
        </Label>
      </View>
    </Press>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { backgroundColor: f.page, flex: 1 },
  header: { alignItems: 'center', flexDirection: 'row', gap: 4, paddingBottom: 12, paddingLeft: 8, paddingRight: 16, paddingTop: 8 },
  back: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  left: { transform: [{ rotate: '90deg' }] },
  box: {
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    borderColor: f.line,
    borderRadius: 24,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    height: 48,
    paddingHorizontal: 18,
  },
  input: { color: f.text, flex: 1, fontSize: 15, height: 48, padding: 0 },
  title: { color: f.text, fontSize: 17, fontWeight: '700', lineHeight: 24, marginBottom: 14, marginTop: 22, paddingHorizontal: 16 },
  list: { gap: 16, paddingHorizontal: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 10, rowGap: 18 },
  half: { paddingHorizontal: 6, width: '50%' },
  place: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  photo: { borderRadius: 14, height: 64, width: 64 },
  photoSmall: { borderRadius: 11, height: 50, width: 50 },
  name: { color: f.text, fontSize: 16, fontWeight: '700', lineHeight: 21 },
  nameSmall: { fontSize: 14, lineHeight: 18 },
  about: { color: f.sub, fontSize: 12.5, lineHeight: 18, marginTop: 1 },
})
