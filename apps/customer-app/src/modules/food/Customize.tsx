import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Button, Icon, Label, color } from '../../ui'
import { limitsOf, rupees, toLine } from './model'
import type { Item } from './model'
import { FoodMark, Photo, Sheet, Stepper, Words, box, icons, text } from './parts'
import { useFood } from './store'

/** Size, add-ons and quantity of one dish. */
export function Customize({ item, shop, onClose }: { item: Item; shop: { id: string; name: string }; onClose: () => void }) {
  const { add } = useFood()
  const [variantId, setVariantId] = useState(item.variants[0]?.id ?? null)
  const [addonIds, setAddonIds] = useState<string[]>([])
  const [wanted, setWanted] = useState(1)

  const { min, max } = limitsOf(item, variantId)
  const quantity = Math.min(Math.max(wanted, min), max || Infinity)
  const line = toLine(item, variantId, addonIds, quantity)

  return (
    <Sheet
      footer={
        <View style={styles.footer}>
          <Stepper name={item.name} onStep={(by) => setWanted(quantity + by)} quantity={quantity} />
          <View style={box.fill}>
            <Button
              icon={icons.bag}
              label={`Add · ${rupees(line.unitPaise * quantity)}`}
              // Closed first: on iPhones the "new cart?" question cannot open over a sheet.
              onPress={() => {
                onClose()
                add(shop, [line])
              }}
            />
          </View>
        </View>
      }
      onClose={onClose}
      title={item.name}
    >
      {item.image !== '' && <Photo style={styles.photo} uri={item.image} />}
      <View style={box.row}>
        <FoodMark type={item.foodType} />
        <Words style={box.fill}>{item.description || shop.name}</Words>
      </View>

      {item.variants.length > 0 && (
        <View accessibilityRole="radiogroup">
          <Label style={text.strong}>Choose a size</Label>
          {item.variants.map((variant) => (
            <Option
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
          <Label style={text.strong}>Add-ons</Label>
          {item.addons.map(({ id, name, pricePaise }) => (
            <Option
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
      {min > 1 && <Words style={text.small}>You need to order at least {min}.</Words>}
    </Sheet>
  )
}

export function Option({
  label,
  price,
  on,
  role,
  onPress,
}: {
  label: string
  price?: string
  on: boolean
  role: 'radio' | 'checkbox'
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityLabel={price ? `${label}, ${price}` : label}
      accessibilityRole={role}
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={styles.option}
    >
      <View style={[styles.box, role === 'radio' && styles.round, on && styles.boxOn]}>
        {on && <Icon size={14} source={icons.check} tint={color.white} />}
      </View>
      <Words style={styles.optionName}>{label}</Words>
      {price && <Label style={styles.optionPrice}>{price}</Label>}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  photo: { borderRadius: 18, height: 170, width: '100%' },
  footer: { alignItems: 'center', flexDirection: 'row', gap: 14 },
  option: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 46 },
  optionName: { color: color.text, flex: 1, fontSize: 14.5 },
  optionPrice: { color: color.navy, fontSize: 14, fontWeight: '600' },
  box: {
    alignItems: 'center',
    borderColor: '#BDB4E6',
    borderRadius: 7,
    borderWidth: 1.6,
    height: 23,
    justifyContent: 'center',
    width: 23,
  },
  round: { borderRadius: 12 },
  boxOn: { backgroundColor: color.purple, borderColor: color.purple },
})
