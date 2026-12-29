import { useEffect, useState } from 'react'
import { Image, RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { z } from 'zod'
import { b2bCategorySchema, b2bHomeSchema, b2bStartTexts } from '@shared/contracts/b2b'
import type { B2bCategory, B2bHome, B2bHomeSection } from '@shared/contracts/b2b'
import { api } from '../../api'
import { useLoad } from '../../kit/useLoad'
import { Arrow, Banners, Btn, Failed, Header, Icon, IconButton, Label, Notice, Photo, Press, ProductCard, ProductGrid, Rail, SectionHead, SkeletonList, Stars, Words, box, color, icons, text } from './parts'
import { categoryPictures } from './pictures'
import { useB2b } from './store'

/** Keeps the last card above the bar at the bottom. */
export const UNDER_BAR = 96

const fetchHome = () => api('/b2b/home', b2bHomeSchema)

export function CartButton() {
  const { cart, open } = useB2b()
  return (
    <View>
      <IconButton icon={icons.bag} label={`Cart, ${cart.length} products`} onPress={() => open({ name: 'cart' })} />
      {cart.length > 0 && <Label pointerEvents="none" style={styles.count}>{cart.length}</Label>}
    </View>
  )
}

/** The first page. The admin chooses its parts, their order and their titles. */
export function Home({ isInFront }: { isInFront: boolean }) {
  const { onClose, open } = useB2b()
  const { top, bottom } = useSafeAreaInsets()
  const { data, error, reload } = useLoad(fetchHome, 0, 'b2b-home')
  const [isPulled, setPulled] = useState(false)
  const texts = data?.texts ?? b2bStartTexts
  const trust = ([['shield', texts.trust[0]], ['receipt', texts.trust[1]], ['coupon', texts.trust[2]]] as const).filter(([, label]) => label)
  useEffect(() => {
    if (isInFront) void reload()
  }, [isInFront, reload])
  return (
    <>
      <View style={[styles.top, { paddingTop: top + 8 }]}>
        <View style={box.row}>
          <Press accessibilityLabel="Back to Infinity" hitSlop={8} onPress={onClose} style={styles.back}><Arrow size={20} tint={color.white} to="left" /></Press>
          <View style={box.fill}>
            <Label accessibilityRole="header" style={styles.title}>{texts.title}</Label>
            {texts.subtitle !== '' && <Label style={styles.sub}>{texts.subtitle}</Label>}
          </View>
          <CartButton />
        </View>
        <Press accessibilityLabel="Search products" onPress={() => open({ name: 'products', title: 'Search' })} style={styles.search}>
          <Icon size={18} source={icons.search} tint={color.sub} />
          <Label style={styles.searchText}>{texts.searchHint}</Label>
        </Press>
      </View>
      <ScrollView
        contentContainerStyle={[box.content, { paddingBottom: bottom + UNDER_BAR }]}
        refreshControl={<RefreshControl onRefresh={() => { setPulled(true); void reload().finally(() => setPulled(false)) }} refreshing={isPulled} tintColor={color.brand} />}
        showsVerticalScrollIndicator={false}
      >
        {trust.length > 0 && (
          <View style={styles.trust}>
            {trust.map(([icon, label]) => (
              <View key={icon} style={styles.trustOne}>
                <Icon size={16} source={icons[icon]} tint={color.brand} />
                <Label style={styles.trustText}>{label}</Label>
              </View>
            ))}
          </View>
        )}
        {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <SkeletonList heights={[170, 120, 240]} />)}
        {data?.sections.map(({ key, title }) => <Section data={data} key={key} name={key} title={title} />)}
        {data && !data.categories.length && <Notice body="Suppliers are getting ready. Please come back soon." icon={icons.store} title="Opening soon" />}
      </ScrollView>
    </>
  )
}

function Section({ name, title, data }: { name: B2bHomeSection; title: string; data: B2bHome }) {
  const { open } = useB2b()
  const texts = data.texts ?? b2bStartTexts
  const openProduct = (id: string) => open({ id, name: 'product' })
  switch (name) {
    case 'banners':
      return (
        <Banners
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
        />
      )
    case 'categories':
      if (!data.categories.length) return null
      return (
        <View>
          <SectionHead onAll={() => open({ name: 'categories' })} title={title} />
          <CategoryGrid categories={data.categories.slice(0, 8)} />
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
  top: { backgroundColor: color.brand, borderBottomLeftRadius: 22, borderBottomRightRadius: 22, gap: 12, paddingBottom: 14, paddingHorizontal: 16 },
  back: { alignItems: 'center', height: 36, justifyContent: 'center', width: 28 },
  title: { color: color.white, fontSize: 20, fontWeight: '800' },
  sub: { color: '#FFFFFFD9', fontSize: 12.5 },
  count: { backgroundColor: color.error, borderRadius: 9, color: color.white, fontSize: 11, fontWeight: '800', minWidth: 18, overflow: 'hidden', paddingHorizontal: 4, position: 'absolute', right: -2, textAlign: 'center', top: -3 },
  search: { alignItems: 'center', backgroundColor: color.white, borderRadius: 14, flexDirection: 'row', gap: 10, height: 46, paddingHorizontal: 14 },
  searchText: { color: color.sub, flex: 1, fontSize: 14 },
  trust: { backgroundColor: color.tint, borderRadius: 14, flexDirection: 'row', padding: 10 },
  trustOne: { alignItems: 'center', flex: 1, gap: 4 },
  trustText: { color: color.deep, fontSize: 11, fontWeight: '700' },
  categories: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 },
  category: { alignItems: 'center', gap: 6, paddingHorizontal: 4, width: '25%' },
  circle: { borderRadius: 32, height: 64, width: 64 },
  letter: { alignItems: 'center', backgroundColor: color.tint, justifyContent: 'center' },
  letterText: { color: color.brand, fontSize: 24, fontWeight: '800' },
  categoryName: { color: color.text, fontSize: 11.5, fontWeight: '600', lineHeight: 15, textAlign: 'center' },
  rfq: { backgroundColor: color.deep, borderRadius: 20, gap: 10, padding: 16 },
  rfqTitle: { color: color.white, fontSize: 18, fontWeight: '800' },
  rfqText: { color: '#FFFFFFE0' },
  supplier: { alignItems: 'center', backgroundColor: color.white, borderColor: color.line, borderRadius: 16, borderWidth: 1, gap: 4, padding: 12, width: 140 },
  logo: { borderRadius: 28, height: 56, width: 56 },
})
