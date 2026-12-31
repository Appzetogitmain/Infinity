import { useEffect, useState } from 'react'
import { Animated, Image, RefreshControl, ScrollView, StyleSheet, View, useAnimatedValue } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { z } from 'zod'
import { b2bCategorySchema, b2bHomeSchema, b2bStartTexts } from '@shared/contracts/b2b'
import type { B2bCategory, B2bHome, B2bHomeSection } from '@shared/contracts/b2b'
import { api } from '../../api'
import { useLoad } from '../../kit/useLoad'
import { BackButton, Banners, Btn, Failed, Header, Icon, Label, Notice, Photo, Press, ProductCard, ProductGrid, Rail, SectionHead, SkeletonList, Stars, Words, box, color, icons, text } from './parts'
import { keepProducts, prepareLists } from './known'
import { categoryPictures } from './pictures'
import { useB2b } from './store'
import { prepareSuppliers } from './Suppliers'

/** Keeps the last card above the bar at the bottom. */
export const UNDER_BAR = 96

const fetchHome = async () => {
  const data = await api('/b2b/home', b2bHomeSchema)
  keepProducts([...data.offers, ...data.featured, ...data.newest])
  void prepareSuppliers(data.suppliers.map(({ id }) => id)).then(() => prepareLists(data.categories.map(({ id }) => id)))
  return data
}

export function CartButton() {
  const { cart, open } = useB2b()
  return (
    <View>
      <Press accessibilityLabel={`Cart, ${cart.length} products`} hitSlop={8} onPress={() => open({ name: 'cart' })} style={styles.cart}><Icon size={17} source={icons.bag} tint={color.text} /></Press>
      {cart.length > 0 && <Label pointerEvents="none" style={styles.count}>{cart.length}</Label>}
    </View>
  )
}

/** The first page. The admin chooses its parts, their order and their titles. */
export function Home({ isInFront }: { isInFront: boolean }) {
  const { book, onClose, open } = useB2b()
  const address = book?.address
  const { top, bottom } = useSafeAreaInsets()
  const { data, error, reload } = useLoad(fetchHome, 0, 'b2b-home')
  const [isPulled, setPulled] = useState(false)
  const texts = data?.texts ?? b2bStartTexts
  useEffect(() => {
    if (isInFront) void reload()
  }, [isInFront, reload])
  return (
    <>
      {/* Stays where it is. The page moves below it. */}
      <View style={[styles.top, { paddingTop: top + 4 }]}>
        <View style={box.row}>
          <BackButton label="Back to Infinity" onPress={onClose} />
          <Press accessibilityLabel={`Delivery location: ${address?.line ?? 'no address yet'}. Change`} onPress={() => open({ name: 'addresses' })} style={styles.place}>
            <View style={styles.pin}><Icon size={17} source={icons.pin} tint={color.brand} /></View>
            <View style={box.fill}>
              <View style={styles.placeTop}>
                <Label adjustsFontSizeToFit={false} style={styles.placeName}>{address ? address.label || 'Deliver to' : 'Add address'}</Label>
                <Icon size={14} source={icons.chevron} tint={color.text} />
              </View>
              <Label adjustsFontSizeToFit={false} style={styles.placeLine}>{address ? `${address.line}, ${address.city}` : 'Where should suppliers deliver?'}</Label>
            </View>
          </Press>
          <CartButton />
        </View>
        <Press accessibilityLabel="Search products" onPress={() => open({ name: 'products', title: 'Search' })} style={styles.search}>
          <Icon size={17} source={icons.search} tint={color.brand} />
          <SearchHint hint={texts.searchHint} words={data?.categories.map(({ name }) => name) ?? []} />
        </Press>
      </View>
      <ScrollView
        contentContainerStyle={[box.content, styles.content, { paddingBottom: bottom + UNDER_BAR }]}
        refreshControl={<RefreshControl onRefresh={() => { setPulled(true); void reload().finally(() => setPulled(false)) }} refreshing={isPulled} tintColor={color.brand} />}
        showsVerticalScrollIndicator={false}
      >
        {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <SkeletonList heights={[170, 120, 240]} />)}
        {data?.sections.map(({ key, title }) => <Section data={data} key={key} name={key} title={title} />)}
        {data && !data.categories.length && <Notice body="Suppliers are getting ready. Please come back soon." icon={icons.store} title="Opening soon" />}
      </ScrollView>
    </>
  )
}

const NEXT_MS = 2600
/** `Search "Office Supplies"`: the categories take turns. Without any it is the hint of the admin. */
function SearchHint({ hint, words }: { hint: string; words: string[] }) {
  const [turn, setTurn] = useState(0)
  const at = useAnimatedValue(0) // 1 below, 0 in its place, -1 above
  const count = words.length
  useEffect(() => {
    if (count < 2) return
    const move = (toValue: number) => Animated.timing(at, { duration: 240, toValue, useNativeDriver: true })
    const timer = setInterval(
      () =>
        move(-1).start(({ finished }) => {
          if (!finished) return
          setTurn((now) => now + 1)
          at.setValue(1)
          move(0).start()
        }),
      NEXT_MS
    )
    return () => {
      clearInterval(timer)
      at.stopAnimation()
      at.setValue(0)
    }
  }, [at, count])
  if (!count) return <Label adjustsFontSizeToFit={false} style={[styles.searchText, box.fill]}>{hint}</Label>
  return (
    <View style={styles.hint}>
      <Label style={styles.searchText}>Search</Label>
      <Animated.View style={[box.fill, { opacity: at.interpolate({ inputRange: [-1, 0, 1], outputRange: [0, 1, 0] }), transform: [{ translateY: at.interpolate({ inputRange: [-1, 1], outputRange: [-14, 14] }) }] }]}>
        <Label adjustsFontSizeToFit={false} style={styles.searchText}>{`"${words[turn % count]}"`}</Label>
      </Animated.View>
    </View>
  )
}

function Section({ name, title, data }: { name: B2bHomeSection; title: string; data: B2bHome }) {
  const { open } = useB2b()
  const texts = data.texts ?? b2bStartTexts
  const openProduct = (id: string) => open({ id, name: 'product' })
  switch (name) {
    case 'banners':
      if (!data.banners.length) return null
      return (
        <View style={styles.banners}><Banners
          banners={data.banners.map((banner) => {
            const category = data.categories.find(({ id }) => id === banner.categoryId)
            return {
              cta: texts.bannerButton,
              id: banner.id,
              image: banner.image,
              label: banner.title || category?.name || 'Banner',
              needsShade: banner.title !== '',
              subtitle: banner.subtitle,
              title: banner.title,
              ...(category ? { onPress: () => open({ category: category.id, name: 'products', title: category.name }) } : {}),
            }
          })}
          ratio={0.5}
        /></View>
      )
    case 'categories':
      if (!data.categories.length) return null
      return (
        <View>
          <SectionHead onAll={() => open({ name: 'categories' })} title={title} />
          <CategoryGrid categories={data.categories.slice(0, 8)} />
        </View>
      )
    case 'offers':
      if (!data.offers.length) return null
      return (
        <View>
          <SectionHead onAll={() => open({ deals: true, name: 'products', title })} title={title} />
          <Rail>{data.offers.map((product) => <ProductCard isRow key={product.id} onPress={() => openProduct(product.id)} product={product} />)}</Rail>
        </View>
      )
    case 'rfq':
      return (
        <View style={styles.rfq}>
          <Label style={styles.rfqTitle}>{title}</Label>
          {texts.rfqText !== '' && <Words style={styles.rfqText}>{texts.rfqText}</Words>}
          <Btn icon={icons.document} label={texts.rfqButton} onPress={() => open({ name: 'new-rfq' })} tone="plain" />
        </View>
      )
    case 'featured':
      if (!data.featured.length) return null
      return (
        <View>
          <SectionHead title={title} />
          <Rail>{data.featured.map((product) => <ProductCard isRow key={product.id} onPress={() => openProduct(product.id)} product={product} />)}</Rail>
        </View>
      )
    case 'suppliers':
      if (!data.suppliers.length) return null
      return (
        <View>
          <SectionHead onAll={() => open({ name: 'suppliers' })} title={title} />
          <Rail>
            {data.suppliers.map((supplier) => (
              <Press key={supplier.id} onPress={() => open({ id: supplier.id, name: 'supplier' })} style={styles.supplier}>
                <Photo icon={icons.store} style={styles.logo} uri={supplier.logo} />
                <Label adjustsFontSizeToFit={false} style={text.strong}>{supplier.name}</Label>
                <Label style={text.small}>{supplier.city}</Label>
                <Stars rating={supplier.rating} ratingCount={supplier.ratingCount} />
              </Press>
            ))}
          </Rail>
        </View>
      )
    case 'newest':
      if (!data.newest.length) return null
      return (
        <View>
          <SectionHead onAll={() => open({ name: 'products', sort: 'newest', title })} title={title} />
          <ProductGrid onOpen={openProduct} products={data.newest} />
        </View>
      )
  }
}

/** The admin's picture, else the app's own picture for this name, else the first letter. */
function CategoryPicture({ name, image }: Pick<B2bCategory, 'name' | 'image'>) {
  const own = categoryPictures[name.trim().toLowerCase()]
  if (image) return <Photo style={styles.circle} uri={image} />
  if (own) return <Image source={own} style={styles.circle} />
  return <View style={[styles.circle, styles.letter]}><Label style={styles.letterText}>{name.slice(0, 1)}</Label></View>
}

function CategoryGrid({ categories }: { categories: B2bCategory[] }) {
  const { open } = useB2b()
  return (
    <View style={styles.categories}>
      {categories.map(({ id, name, image }) => (
        <Press key={id} onPress={() => open({ category: id, name: 'products', title: name })} style={styles.category}>
          <CategoryPicture image={image} name={name} />
          <Label adjustsFontSizeToFit={false} numberOfLines={2} style={styles.categoryName}>{name}</Label>
        </Press>
      ))}
    </View>
  )
}

const fetchCategories = () => api('/b2b/categories', z.array(b2bCategorySchema))
export function CategoriesPage() {
  const { back } = useB2b()
  const { bottom } = useSafeAreaInsets()
  const { data, error, reload } = useLoad(fetchCategories, 0, 'b2b-categories')
  return (
    <>
      <Header onBack={back} right={<CartButton />} title="All categories" />
      <ScrollView contentContainerStyle={[box.content, { paddingBottom: bottom + UNDER_BAR }]}>
        {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <SkeletonList heights={[120, 120, 120]} />)}
        {data && (data.length ? <CategoryGrid categories={data} /> : <Notice icon={icons.grid} title="No categories yet" />)}
      </ScrollView>
    </>
  )
}

const styles = StyleSheet.create({
  top: { backgroundColor: color.page, gap: 6, paddingBottom: 6, paddingHorizontal: 16 },
  content: { gap: 6, paddingTop: 2 },
  // The strip has room of its own around it.
  banners: { marginBottom: -8 },
  cart: { alignItems: 'center', backgroundColor: color.white, borderColor: color.line, borderRadius: 12, borderWidth: 1, height: 36, justifyContent: 'center', width: 36 },
  place: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 8, minHeight: 44 },
  pin: { alignItems: 'center', backgroundColor: color.tint, borderRadius: 11, height: 34, justifyContent: 'center', width: 34 },
  placeTop: { alignItems: 'center', flexDirection: 'row', gap: 3 },
  placeName: { color: color.text, flexShrink: 1, fontSize: 16, fontWeight: '800', lineHeight: 22 },
  placeLine: { color: color.sub, fontSize: 12, fontWeight: '500', lineHeight: 16 },
  count: { backgroundColor: color.error, borderRadius: 8, color: color.white, fontSize: 10, fontWeight: '800', minWidth: 16, overflow: 'hidden', paddingHorizontal: 4, position: 'absolute', right: -2, textAlign: 'center', top: -3 },
  search: { alignItems: 'center', backgroundColor: color.white, borderColor: color.line, borderRadius: 12, borderWidth: 1, boxShadow: '0px 2px 8px #1118270F', flexDirection: 'row', gap: 8, height: 38, paddingHorizontal: 11 },
  hint: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 4, overflow: 'hidden' },
  searchText: { color: color.sub, fontSize: 14 },
  categories: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 },
  category: { alignItems: 'center', gap: 6, paddingHorizontal: 4, width: '25%' },
  circle: { borderRadius: 32, height: 64, width: 64 },
  letter: { alignItems: 'center', backgroundColor: color.tint, justifyContent: 'center' },
  letterText: { color: color.brand, fontSize: 24, fontWeight: '800' },
  categoryName: { color: color.text, fontSize: 12, fontWeight: '600', lineHeight: 15, textAlign: 'center' },
  rfq: { backgroundColor: color.deep, borderRadius: 20, gap: 10, padding: 16 },
  rfqTitle: { color: color.white, fontSize: 18, fontWeight: '800' },
  rfqText: { color: '#FFFFFFE0' },
  supplier: { alignItems: 'center', backgroundColor: color.white, borderColor: color.line, borderRadius: 16, borderWidth: 1, gap: 4, padding: 12, width: 140 },
  logo: { borderRadius: 28, height: 56, width: 56 },
})
