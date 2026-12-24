import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Icon, Label } from '../../ui'
import { Heart } from './Heart'
import { limitsOf, offOf, rupees, toLine } from './model'
import type { Item, Shop } from './model'
import { box, Btn, f, FoodMark, icons, Photo, Sheet, Stepper, Words } from './parts'
import { useFood } from './store'

/** One dish: its photo and words, then size, add-ons and quantity. */
export function Customize({ item, shop, onClose }: { item: Item; shop: Shop; onClose: () => void }) {
  const { add } = useFood()
  const [variantId, setVariantId] = useState(item.variants[0]?.id ?? null)
  const [addonIds, setAddonIds] = useState<string[]>([])
  const [wanted, setWanted] = useState(1)

  const { min, max } = limitsOf(item, variantId)
  const quantity = Math.min(Math.max(wanted, min), max || Infinity)
  const line = toLine(item, variantId, addonIds, quantity)
  const canBuy = shop.isOpen && item.isAvailable

  return (
    <Sheet
      footer={
        <Btn
          disabled={!canBuy}
          icon={icons.bag}
          label={canBuy ? `Add to cart · ${rupees(line.unitPaise * quantity)}` : shop.isOpen ? 'Not available now' : 'Closed now'}
          // Closed first: on iPhones the "new cart?" question cannot open over a sheet.
          onPress={() => {
            onClose()
            add(shop, [line])
          }}
        />
      }
      onClose={onClose}
      title={item.name}
    >
      {item.image !== '' && <Photo style={styles.photo} uri={item.image} />}
      <View style={box.row}>
        <FoodMark type={item.foodType} />
        <Label adjustsFontSizeToFit={false} style={styles.from}>
          From {shop.name}
        </Label>
        <Label style={styles.price}>{rupees(line.unitPaise)}</Label>
        {offOf(item) > 0 && addonIds.length === 0 && <Label style={styles.mrp}>{rupees(item.mrpPaise)}</Label>}
        <Heart id={item.id} kind="item" name={item.name} onWhite />
      </View>
      {item.description !== '' && <Words style={styles.about}>{item.description}</Words>}

      {item.variants.length > 0 && (
        <View accessibilityRole="radiogroup">
          <Label accessibilityRole="header" style={styles.group}>
            Choose a size
          </Label>
          {item.variants.map((variant) => (
            <Choice
              key={variant.id}
              label={variant.name}
              on={variant.id === variantId}
              onPress={() => setVariantId(variant.id)}
              price={rupees(variant.pricePaise)}
              role="radio"
            />
          ))}
        </View>
      )}
      {item.addons.length > 0 && (
        <View>
          <Label accessibilityRole="header" style={styles.group}>
            Add-ons
          </Label>
          {item.addons.map(({ id, name, pricePaise }) => (
            <Choice
              key={id}
              label={name}
              on={addonIds.includes(id)}
              onPress={() =>
                setAddonIds((now) => (now.includes(id) ? now.filter((other) => other !== id) : [...now, id]))
              }
              price={`+${rupees(pricePaise)}`}
              role="checkbox"
            />
          ))}
        </View>
      )}

      {canBuy && (
        <View style={box.between}>
          <View>
            <Label style={styles.group}>Quantity</Label>
            {min > 1 && <Words style={styles.hint}>You need to order at least {min}.</Words>}
          </View>
          <Stepper name={item.name} onStep={(by) => setWanted(quantity + by)} quantity={quantity} />
        </View>
      )}
    </Sheet>
  )
}

/** A size (a ring with a dot) or an add-on (a box with a tick), with its price at the end. */
function Choice({
  label,
  price,
  on,
  role,
  onPress,
}: {
  label: string
  price: string
  on: boolean
  role: 'radio' | 'checkbox'
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityLabel={`${label}, ${price}`}
      accessibilityRole={role}
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={styles.choice}
    >
      {role === 'radio' ? (
        <View style={[styles.ring, on && styles.ringOn]}>{on && <View style={styles.dot} />}</View>
      ) : (
        <View style={[styles.check, on && styles.checkOn]}>
          {on && <Icon size={14} source={icons.check} tint={f.white} />}
        </View>
      )}
      <Words style={styles.choiceName}>{label}</Words>
      <Label style={styles.choicePrice}>{price}</Label>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  photo: { aspectRatio: 2, borderRadius: 16, width: '100%' },
  from: { color: f.sub, flex: 1, fontSize: 12 },
  price: { color: f.text, fontSize: 16, fontWeight: '700' },
  mrp: { color: f.muted, fontSize: 12, textDecorationLine: 'line-through' },
  about: { fontSize: 14, lineHeight: 20 },
  group: { color: f.text, fontSize: 14, fontWeight: '700', marginTop: 4 },
  hint: { fontSize: 12 },

  choice: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 48 },
  choiceName: { color: f.text, flex: 1, fontSize: 14 },
  choicePrice: { color: f.sub, fontSize: 14, fontWeight: '500' },
  ring: {
    alignItems: 'center',
    borderColor: '#9CA3AF',
    borderRadius: 11,
    borderWidth: 2,
    height: 22,
    justifyContent: 'center',
    width: 22,
  },
  ringOn: { borderColor: f.red },
  dot: { backgroundColor: f.red, borderRadius: 5, height: 10, width: 10 },
  check: {
    alignItems: 'center',
    borderColor: '#9CA3AF',
    borderRadius: 6,
    borderWidth: 2,
    height: 22,
    justifyContent: 'center',
    width: 22,
  },
  checkOn: { backgroundColor: f.red, borderColor: f.red },
})
