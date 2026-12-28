import { useState } from 'react'
import { Image, ScrollView, StyleSheet, View } from 'react-native'
import type { BeautyBanner } from '@shared/contracts/beauty'
import { photoUrl } from '../../api'
import { Icon, Label, Press, Words, color, icons, serif, shade } from './parts'

const GAP = 12
/** How much wider than high a banner is, on every phone. Long words make it higher. */
const SHAPE = 2.35

/** The pictures an admin added. Several stand side by side and slide. */
export function Banners({ banners, onPress }: { banners: BeautyBanner[]; onPress: (banner: BeautyBanner) => void }) {
  const [wide, setWide] = useState(0)
  const isSmall = wide < 340
  const [failed, setFailed] = useState<readonly string[]>([])
  // A picture that does not load leaves no empty box.
  const shown = banners.filter(({ image }) => !failed.includes(image))
  if (!shown.length) return null
  const cardWide = shown.length > 1 ? wide - 24 : wide
  return (
    <View onLayout={(event) => setWide(event.nativeEvent.layout.width)}>
      <ScrollView contentContainerStyle={styles.strip} decelerationRate="fast" horizontal scrollEnabled={shown.length > 1} showsHorizontalScrollIndicator={false} snapToInterval={cardWide + GAP}>
        {wide > 0 &&
          shown.map((banner) => (
            <Press
              accessibilityLabel={[banner.badge, banner.title, banner.subtitle].filter(Boolean).join('. ') || 'Banner'}
              accessibilityRole={banner.linkType === 'none' ? 'image' : 'button'}
              disabled={banner.linkType === 'none'}
              key={banner.id}
              onPress={() => onPress(banner)}
              // The edge of the next one shows that there are more.
              style={[styles.card, { minHeight: Math.min(240, cardWide / SHAPE), width: cardWide }]}
            >
              <Image onError={() => setFailed((now) => [...now, banner.image])} resizeMode="cover" source={{ uri: photoUrl(banner.image) }} style={styles.fill} />
              {banner.title !== '' && (
                <View style={[styles.words, shade(`linear-gradient(90deg, ${color.deep} 0%, ${color.deep}E6 50%, ${color.deep}00 92%)`)]}>
                  {banner.badge !== '' && (
                    <View style={styles.badge}>
                      <Icon size={11} source={icons.star} tint={color.deep} />
                      <Label style={[styles.badgeText, styles.shrink]}>{banner.badge}</Label>
                    </View>
                  )}
                  <Words style={[styles.title, isSmall && styles.small]}>
                    {/* "40%" and "₹200" stand out. */}
                    {banner.title.split(/(\d+%|₹\s?[\d,]+)/).map((part, i) => (i % 2 ? <Words key={i} style={[styles.strong, isSmall && styles.small]}>{part}</Words> : part))}
                  </Words>
                  {banner.subtitle !== '' && <Words style={styles.subtitle}>{banner.subtitle}</Words>}
                  {banner.buttonText !== '' && banner.linkType !== 'none' && (
                    <View style={styles.button}><Label style={styles.buttonText}>{banner.buttonText}  →</Label></View>
                  )}
                </View>
              )}
            </Press>
          ))}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  strip: { gap: GAP },
  card: { backgroundColor: color.deep, borderRadius: 20, overflow: 'hidden' },
  fill: { height: '100%', position: 'absolute', width: '100%' },
  words: { alignItems: 'flex-start', flex: 1, gap: 4, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 14 },
  shrink: { flexShrink: 1 },
  small: { fontSize: 18, lineHeight: 23 },
  badge: { alignItems: 'center', backgroundColor: '#FBE6B5', borderRadius: 10, flexDirection: 'row', gap: 4, maxWidth: '100%', paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: color.deep, fontSize: 11, fontWeight: '700' },
  title: { ...serif, color: color.white, fontSize: 21, lineHeight: 26, maxWidth: '70%' },
  strong: { ...serif, color: color.lime, fontSize: 21, lineHeight: 26 },
  subtitle: { color: '#FFFFFFE6', fontSize: 12.5, lineHeight: 17, maxWidth: '66%' },
  button: { backgroundColor: color.white, borderRadius: 15, marginTop: 4, paddingHorizontal: 14, paddingVertical: 6 },
  buttonText: { color: color.deep, fontSize: 12.5, fontWeight: '700' },
})
