/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import type { CategoryDto } from '@shared/contracts/grocery'

/** The drawings of the app. They are made by design/grocery and only stand where the admin has not uploaded a picture. */
export const art = {
  atta: require('./images/art-atta.webp'),
  baby: require('./images/art-baby.webp'),
  basket: require('./images/art-basket.webp'),
  bath: require('./images/art-bath.webp'),
  biscuits: require('./images/art-biscuits.webp'),
  books: require('./images/art-books.webp'),
  clean: require('./images/art-clean.webp'),
  dairy: require('./images/art-dairy.webp'),
  drinks: require('./images/art-drinks.webp'),
  dryfruits: require('./images/art-dryfruits.webp'),
  gadgets: require('./images/art-gadgets.webp'),
  gifts: require('./images/art-gifts.webp'),
  hair: require('./images/art-hair.webp'),
  home: require('./images/art-home.webp'),
  icecream: require('./images/art-icecream.webp'),
  instant: require('./images/art-instant.webp'),
  kitchen: require('./images/art-kitchen.webp'),
  makeup: require('./images/art-makeup.webp'),
  masala: require('./images/art-masala.webp'),
  meat: require('./images/art-meat.webp'),
  pet: require('./images/art-pet.webp'),
  pharma: require('./images/art-pharma.webp'),
  sauces: require('./images/art-sauces.webp'),
  skin: require('./images/art-skin.webp'),
  snacks: require('./images/art-snacks.webp'),
  sweets: require('./images/art-sweets.webp'),
  tea: require('./images/art-tea.webp'),
  toys: require('./images/art-toys.webp'),
  veg: require('./images/art-veg.webp'),
} as const satisfies Record<string, number>

const drawings: [words: RegExp, drawing: number][] = [
  [/dry ?fruit|\bnuts?\b|cereal/i, art.dryfruits],
  [/veg|fruit|sabzi/i, art.veg],
  [/dairy|milk|bread|egg|bakery/i, art.dairy],
  [/masala|spice|\boil\b|ghee/i, art.masala],
  [/atta|rice|\bdal\b|flour|pulse/i, art.atta],
  [/meat|chicken|fish/i, art.meat],
  [/snack|chips|namkeen/i, art.snacks],
  [/biscuit|cookie/i, art.biscuits],
  [/sweet|chocolate|cand(y|ies)|mithai/i, art.sweets],
  [/ice ?cream|frozen/i, art.icecream],
  [/\bteas?\b|coffee/i, art.tea],
  [/drink|juice|beverage|water/i, art.drinks],
  [/instant|noodle/i, art.instant],
  [/sauce|spread|jam/i, art.sauces],
  [/hair/i, art.hair],
  [/skin|face/i, art.skin],
  [/beauty|cosmetic|make-?up/i, art.makeup],
  [/baby/i, art.baby],
  [/\bpets?\b/i, art.pet],
  [/bath|personal|hygiene/i, art.bath],
  [/pharma|medicine|health/i, art.pharma],
  [/clean|house|laundry|repellent/i, art.clean],
  [/toy|game/i, art.toys],
  [/book|station/i, art.books],
  [/electronic|gadget|appliance/i, art.gadgets],
  [/kitchen/i, art.kitchen],
  [/gift/i, art.gifts],
  [/home|decor/i, art.home],
]
/** A drawing for a category without a picture. */
export const artOf = (name: string) => drawings.find(([words]) => words.test(name))?.[1] ?? art.basket

/** The header from top to bottom. The words on it are dark, so its colours are light. */
type Look = { icon: number; shade: string; picture?: number; /** Behind the first part of the page, where the header goes on. */ under?: string }

export type TopTab = Look & {
  key: string
  label: string
  /** False for the tab "All". */
  isCategory?: boolean
  /** What the search box suggests. */
  hints?: string[]
}

/** The header of the pages without tabs, and of the categories without a look of their own. */
const sunny = 'linear-gradient(180deg, #F8CB48 0%, #F8D56B 24%, #F9DF90 48%, #FAECC2 78%, #FBF8ED 100%)'

/** An icon and colours for a category, by its name. The categories come from the admin; one that fits nowhere here gets a basket on yellow. */
const looks: [words: RegExp, look: Look][] = [
  [
    /winter|woollen|heater/i,
    { icon: require('./images/tab-winter.png'), picture: require('./images/top-winter.webp'), shade: 'linear-gradient(180deg, #C8ECFB 0%, #74BDD8 100%)', under: 'linear-gradient(180deg, #74BDD8 0%, #FFFFFF 100%)' },
  ],
  [/sweet|chocolate|cand(y|ies)|mithai/i, { icon: require('./images/tab-sweets.png'), picture: require('./images/top-gifting.webp'), shade: 'linear-gradient(180deg, #F8DC9F 0%, #FEF9ED 100%)' }],
  [/gift/i, { icon: require('./images/tab-gifting.png'), picture: require('./images/top-gifting.webp'), shade: 'linear-gradient(180deg, #F8DC9F 0%, #FEF9ED 100%)' }],
  [/baby|\bkids?\b|\btoys?\b|child/i, { icon: require('./images/tab-kids.png'), shade: 'linear-gradient(180deg, #A9EDE7 0%, #C1F4EF 55%, #F4FDFC 100%)' }],
  [
    /decor|furnish|\bhome\b/i,
    { icon: require('./images/tab-decor.png'), picture: require('./images/top-decor.webp'), shade: 'linear-gradient(180deg, #DEBFAC 0%, #FAE6C9 100%)', under: 'linear-gradient(180deg, #FAE6C9 0%, #FFFFFF 100%)' },
  ],
  [/\bpets?\b/i, { icon: require('./images/tab-pet.png'), shade: sunny }],
  [/imported|global|world|gourmet/i, { icon: require('./images/tab-imported.png'), picture: require('./images/top-imported.webp'), shade: 'linear-gradient(180deg, #EFE3D9 0%, #E9DFD3 100%)' }],
  [/dry ?fruit|snack|biscuit|cookie|namkeen|chips/i, { icon: require('./images/tab-snacks.png'), shade: sunny }],
  [/veg|fruit|sabzi/i, { icon: require('./images/tab-veg.png'), shade: 'linear-gradient(180deg, #A6DFA0 0%, #CDEFC8 55%, #F7FCF5 100%)' }],
  [/dairy|milk|bread|bakery/i, { icon: require('./images/tab-dairy.png'), shade: 'linear-gradient(180deg, #A9D3F7 0%, #CFE6FB 55%, #F6FAFF 100%)' }],
  [/masala|spice|\boil\b|ghee/i, { icon: require('./images/tab-oil.png'), shade: sunny }],
  [/atta|rice|\bdal\b|flour|pulse/i, { icon: require('./images/tab-atta.png'), shade: sunny }],
  [/electronic|gadget|appliance|mobile/i, { icon: require('./images/tab-electronics.png'), shade: sunny }],
  [/drink|beverage|juice|\bteas?\b|coffee/i, { icon: require('./images/tab-drinks.png'), shade: 'linear-gradient(180deg, #FFBE8A 0%, #FFD9B8 55%, #FFF8F1 100%)' }],
  [/beauty|cosmetic|make-?up|personal|\bskin|\bhair/i, { icon: require('./images/tab-beauty.png'), shade: 'linear-gradient(180deg, #F7B4CB 0%, #FAD2DF 55%, #FEF6F9 100%)' }],
  [/pharma|medicine|health|wellness/i, { icon: require('./images/tab-pharmacy.png'), shade: 'linear-gradient(180deg, #9EDDF0 0%, #C7ECF7 55%, #F5FCFE 100%)' }],
  [/clean|house|laundry/i, { icon: require('./images/tab-clean.png'), shade: 'linear-gradient(180deg, #9EDDF0 0%, #C7ECF7 55%, #F5FCFE 100%)' }],
]

/** The mint of the card "Healthcare" on the home page of the app. */
export const mint = { deep: '#C0F5E5', ink: '#0B3B34', soft: '#D4F7EE' }

export const allTab: TopTab = {
  icon: require('./images/tab-all.png'),
  hints: ['milk', 'atta', 'chocolates', 'bread', 'eggs', 'fruits'],
  key: 'all',
  label: 'All',
  shade: `linear-gradient(180deg, ${mint.deep} 0%, ${mint.soft} 100%)`,
  under: `linear-gradient(180deg, ${mint.soft} 0%, #FFFFFF 100%)`,
}

/** The tab of a category an admin made, with what is sold in it as the words of the search box. */
export const tabOf = (category: CategoryDto, products: string[]): TopTab => ({
  ...(looks.find(([words]) => words.test(category.name))?.[1] ?? { icon: require('./images/tab-basket.png'), shade: sunny }),
  isCategory: true,
  hints: products.length ? products.slice(0, 6).map((name) => name.toLowerCase()) : undefined,
  key: category.id,
  label: category.name,
})
