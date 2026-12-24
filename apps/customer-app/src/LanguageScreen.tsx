/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { Animated, FlatList, Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { language } from './language'
import { languages } from './languages'
import { SearchField } from './PlaceSearch'
import { RevealScreen, rise } from './RevealScreen'
import { Empty, Icon, Label, color, themed, tone } from './ui'

const ROW = 60

/** Page with every language. One tap changes the whole app, this page included. */
export function LanguageScreen({
  from,
  onClose,
  onPick,
}: {
  from: { x: number; y: number }
  onClose: () => void
  onPick: (code: string) => void
}) {
  const insets = useSafeAreaInsets()
  const [text, setText] = useState('')
  // The current language is on top when the page opens, and stays there so that no row jumps.
  const [all] = useState(() => [
    ...languages.filter(([code]) => code === language),
    ...languages.filter(([code]) => code !== language),
  ])
  // The rows keep one function, or a tap would render all of them again.
  const latest = useRef(onPick)
  useEffect(() => {
    latest.current = onPick
  })
  const pick = useCallback((code: string) => latest.current(code), [])
  const words = text.trim().toLowerCase()
  const found = all.filter((names) => names.some((name) => name.toLowerCase().includes(words)))

  return (
    <RevealScreen from={from} onClose={onClose} title="Language">
      {(during) => (
        <Animated.View style={[styles.fill, rise(during, 0.45)]}>
          <View style={styles.search}>
            <SearchField label="Search language" onChange={setText} text={text} />
          </View>
          <FlatList
            ListEmptyComponent={
              <Empty
                icon={require('./images/language.png')}
                text="Try its name in English"
                title="No language found"
              />
            }
            contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
            data={found}
            extraData={language}
            getItemLayout={(_, index) => ({ index, length: ROW, offset: ROW * index })}
            initialNumToRender={12}
            windowSize={5}
            keyExtractor={([code]) => code}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            renderItem={({ item: [code, own, english], index }) => (
              <Row
                code={code}
                english={english}
                first={index === 0}
                last={index === found.length - 1}
                onPick={pick}
                own={own}
                selected={code === language}
              />
            )}
            showsVerticalScrollIndicator={false}
          />
        </Animated.View>
      )}
    </RevealScreen>
  )
}

/** Only the two rows that a tap changes render again. */
const Row = memo(function Row({
  code,
  own,
  english,
  first,
  last,
  selected,
  onPick,
}: {
  code: string
  own: string
  english: string
  first: boolean
  last: boolean
  selected: boolean
  onPick: (code: string) => void
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={() => onPick(code)}
      style={({ pressed }) => [
        styles.row,
        first && styles.first,
        last && styles.last,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.fill}>
        <Label style={[styles.own, selected && styles.selected]}>{own}</Label>
        {own !== english && <Label style={styles.english}>{english}</Label>}
      </View>
      {selected && <Icon source={require('./images/check.png')} size={22} tint={color.brand} />}
    </Pressable>
  )
})

const styles = themed(() => ({
  fill: { flex: 1 },
  pressed: { opacity: 0.7 },
  search: { paddingBottom: 14, paddingHorizontal: 16, paddingTop: 8 },
  content: { paddingHorizontal: 16 },
  row: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderColor: tone('#E6F3EE'),
    borderTopWidth: 1,
    flexDirection: 'row',
    height: ROW,
    paddingHorizontal: 16,
  },
  first: { borderTopLeftRadius: 16, borderTopRightRadius: 16, borderTopWidth: 0 },
  last: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16 },
  own: { color: '#00002B', fontSize: 16 },
  selected: { color: color.brand, fontWeight: '700' },
  english: { color: color.textMuted, fontSize: 12.5 },
}))
