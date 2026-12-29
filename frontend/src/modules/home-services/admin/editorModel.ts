import type { HsBlock } from '@shared/contracts/home-services'

/** "whats_included" and "stage1Title" as a person writes them. */
export const tidyName = (name: string) => {
  const words = name.replace(/_/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/ Url$/, '').toLowerCase().trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** The same shape with nothing in it. */
export function blank(value: unknown): unknown {
  if (Array.isArray(value)) return []
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, inside]) => [key, /^_?id$/.test(key) ? crypto.randomUUID() : blank(inside)]))
  if (typeof value === 'boolean') return true
  if (typeof value === 'number') return 0
  return typeof value === 'string' ? '' : null
}

const link = { targetCategoryId: null, targetServiceId: null, slug: '' }
/** What a new row holds when the list is still empty. */
const rows: Record<string, unknown> = {
  banners: { url: '', type: 'image' }, booked: { title: '', imageUrl: '', rating: '', ...link }, cards: { title: '', imageUrl: '', price: '', rating: '', ...link },
  categories: { title: '', icon: 'FiHelpCircle', color: '#0f766e', questions: [] }, curated: { title: '', gifUrl: '', ...link }, faqs: { question: '', answer: '' },
  noteworthy: { title: '', imageUrl: '', ...link }, promos: { title: '', subtitle: '', imageUrl: '', buttonText: 'Book Now', ...link }, questions: { q: '', a: '' },
  steps: { title: '', desc: '' }, trustItems: { icon: '✅', title: '', description: '', color: '#0f766e' }, categorySections: { title: '', seeAllTargetCategoryId: null, cards: [] },
  features: { title: '', description: '', iconName: 'FiCheckCircle' }, inspirations: { title: '', image: '' }, reels: { id: '', title: '', videoUrl: '', targetId: '', targetType: '' },
}
export const newRow = (name: string, now: unknown[]) => structuredClone(now.length ? blank(now[0]) : (rows[name] ?? ''))

const blocks: Record<HsBlock['type'], Record<string, unknown>> = {
  banner_slider: { banners: [] }, before_after: { title: 'Before & After', beforeImage: '', afterImage: '' }, faq: { title: 'Questions', faqs: [] }, image_gallery: { images: [] },
  please_note: { title: 'Please note', notes: [] }, process: { title: 'Our Process', steps: [] }, rate_card: { title: 'Rate card', iconUrl: '', linkUrl: '', iconType: 'document', linkLabel: '' },
  reviews: { minRating: 4, showCount: 5 }, warranty: { title: 'Our Guarantee', duration: '', description: '' }, whats_included: { title: "What's Included", items: [] },
  whats_not_included: { title: "What's Excluded", items: [] },
}
export const newBlock = (type: HsBlock['type']): HsBlock => ({ type, data: structuredClone(blocks[type]) })
