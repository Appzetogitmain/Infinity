import { useCallback, useState } from 'react'
import { Linking, ScrollView, View } from 'react-native'
import { beautyReviewSchema, salonPageSchema, serviceCategories, shopSchema } from '@shared/contracts/beauty'
import type { ServiceDto, StaffDto } from '@shared/contracts/beauty'
import { z } from 'zod'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { Chip, Chips, Failed, Footer, Header, Option, Photo, Press, Sheet, SkeletonList, TextLink, Words, box, icons, text } from '../../kit/parts'
import { useLoad } from '../../kit/useLoad'
import { Button, color, themed } from '../../ui'
import { gap } from './layout'
import { MAX_ITEMS, asksWho, categoryNames, dateOf, duration, genderNames, hoursOn, isFromPrice, levelNames, minutesOf, nameOf, percent, priceOf, servesNames, servicesFor, showDay, totalOf } from './model'
import type { Choice } from './model'
import { Heart, Rating } from './SalonCard'
import { useBeauty } from './store'

const whoOptions = [['women', 'Women'], ['men', 'Men']] as const
const reviewsSchema = z.array(beautyReviewSchema)

/** One salon: its services, people and reviews. Chosen services are kept here until the time is picked. */
export function SalonPage({ id }: { id: string }) {
  const { open, back } = useBeauty()
  const load = useCallback(() => api(`/beauty/salons/${id}`, salonPageSchema), [id])
  const { data, error, reload } = useLoad(load, 0, `beauty-salon-${id}`)
  const loadReviews = useCallback(() => api(`/beauty/salons/${id}/reviews`, reviewsSchema), [id])
  const { data: reviews } = useLoad(loadReviews, 0, `beauty-reviews-${id}`)
  const loadShop = useCallback(() => api(`/beauty/salons/${id}/shop`, shopSchema), [id])
  const { data: shop } = useLoad(loadShop, 0, `beauty-shop-${id}`)
  const [picks, setPicks] = useState<Choice[]>([])
  const [choosing, setChoosing] = useState<ServiceDto>()
  const [who, setWho] = useState<'women' | 'men'>()
  const [allReviews, setAllReviews] = useState(false)
  const [today] = useState(() => dateOf(Date.now()))

  if (!data) {
    return (
      <>
        <Header onBack={back} title="Salon" />
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <SkeletonList heights={[180, 90, 90, 90]} />}
      </>
    )
  }
  const { salon, services, staff } = data
  const doers = (service: ServiceDto) => staff.filter(({ serviceIds }) => serviceIds.includes(service.id))
  const { latitude, longitude } = salon.location
  const shopParts = shop ? [shop.plans.length && 'packages', shop.products.length && 'products', shop.courses.length && 'courses'].filter(Boolean) : []
  const shown = servicesFor(services, who)

  return (
    <>
      <Header onBack={back} right={<Heart salon={salon} />} title={salon.name} />
      <ScrollView contentContainerStyle={box.content}>
        <Photo icon={icons.store} style={styles.photo} uri={salon.photos[0] ?? ''} />
        <View style={box.card}>
          <View style={box.between}>
            <Words style={[text.title, styles.shrink]}>{salon.name}</Words>
            <Rating salon={salon} />
          </View>
          <Words>{[salon.addressLine, salon.area, salon.city].filter(Boolean).join(', ')}</Words>
          <Words>{servesNames[salon.serves]} · Usually today {hoursOn(salon.hours, today)}</Words>
          {salon.offersHome && <Words>Also comes to your home, up to {salon.homeRadiusKm} km{salon.travelPaise ? ` · travel ${rupees(salon.travelPaise)}` : ' · no travel charge'}</Words>}
          {salon.isClinic && <Words>Clinic with a checked licence</Words>}
          {salon.description ? <Words>{salon.description}</Words> : null}
          <TextLink label="Show on the map" onPress={() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`)} />
          {!salon.isAcceptingBookings && <Words style={text.error}>This salon is not taking bookings right now.</Words>}
        </View>

        {shopParts.length > 0 && (
          <Press onPress={() => open({ name: 'shop', salon })} style={box.card}>
            <Words style={text.strong}>Also from this salon</Words>
            <Words style={styles.price}>See {shopParts.join(', ')}</Words>
          </Press>
        )}
        {salon.serves === 'all' && asksWho(services) && (
          <Chips>
            <Chip label="All" on={!who} onPress={() => setWho(undefined)} />
            {whoOptions.map(([one, label]) => <Chip key={one} label={label} on={who === one} onPress={() => setWho(one)} />)}
          </Chips>
        )}
        {serviceCategories.map((category) => {
          const list = shown.filter((service) => service.category === category)
          if (!list.length) return null
          return (
            <View key={category} style={gap}>
              <Words style={text.title}>{categoryNames[category]}</Words>
              {list.map((service) => {
                const at = picks.findIndex((pick) => pick.service.id === service.id)
                const canBook = salon.isAcceptingBookings && doers(service).length > 0
                const from = Math.min(...service.options.map(({ pricePaise }) => pricePaise))
                return (
                  <View key={service.id} style={[box.card, box.row]}>
                    <View style={box.fill}>
                      <Words style={text.strong}>{service.name}</Words>
                      <Words style={styles.price}>{service.options.length > 1 ? 'From ' : ''}{rupees(from)} · {duration(Math.min(...service.options.map(({ id: optionId }) => minutesOf({ addonIds: [], optionId, service }))))}</Words>
                      {salon.serves === 'all' && service.forWhom !== 'all' && <Words style={text.small}>{servesNames[service.forWhom]}</Words>}
                      {service.description ? <Words style={text.small}>{service.description}</Words> : null}
                      {salon.offersHome && service.isAtHome && <Words style={text.small}>Also at your home</Words>}
                      {service.advanceBps > 0 && <Words style={text.small}>{percent(service.advanceBps)} is paid when booking</Words>}
                      {service.comboOf.length > 0 && <Words style={text.small}>Includes {service.comboOf.map((part) => services.find((one) => one.id === part)?.name).filter(Boolean).join(', ')}</Words>}
                      {service.needsPatchTest && <Words style={text.small}>Needs a patch test at the salon before</Words>}
                    </View>
                    {canBook ? (
                      <Press
                        accessibilityLabel={at < 0 ? `Add ${service.name}` : `Remove ${service.name}`}
                        bounce
                        disabled={at < 0 && picks.length >= MAX_ITEMS}
                        onPress={() => (at < 0 ? setChoosing(service) : setPicks(picks.filter((_, i) => i !== at)))}
                        style={[styles.add, at >= 0 && styles.added]}
                      >
                        <Words style={[styles.addText, at >= 0 && styles.addedText]}>{at < 0 ? 'Add' : 'Remove'}</Words>
                      </Press>
                    ) : (
                      <Words style={text.small}>Not now</Words>
                    )}
                  </View>
                )
              })}
            </View>
          )
        })}
        {!shown.length && <Words>{services.length ? 'This salon has no services for this choice.' : 'This salon has not added its services yet.'}</Words>}

        {staff.length > 0 && (
          <View style={box.card}>
            <Words style={text.strong}>The team</Words>
            {staff.map((one) => (
              <View key={one.id} style={box.row}>
                <Photo icon={icons.person} style={styles.face} uri={one.photo} />
                <View style={box.fill}>
                  <Words style={text.strong}>{one.name}</Words>
                  <Words style={text.small}>{levelNames[one.level]}{one.about ? ` · ${one.about}` : ''}</Words>
                </View>
              </View>
            ))}
          </View>
        )}
        {reviews && reviews.length > 0 && (
          <View style={box.card}>
            <Words style={text.strong}>Reviews</Words>
            {(allReviews ? reviews : reviews.slice(0, 3)).map((review) => (
              <View key={review.id}>
                <Words style={styles.price}>{'★'.repeat(review.rating)} {review.customerName}</Words>
                {review.comment ? <Words>{review.comment}</Words> : null}
                <Words style={text.small}>{showDay(dateOf(review.createdAt), today)}</Words>
              </View>
            ))}
            {reviews.length > 3 && !allReviews && <TextLink label={`Show all ${reviews.length}`} onPress={() => setAllReviews(true)} />}
          </View>
        )}
      </ScrollView>
      {picks.length > 0 && (
        <Footer problem="">
          <Button
            label={`${picks.length} ${picks.length === 1 ? 'service' : 'services'} · ${picks.some(isFromPrice) ? 'from ' : ''}${rupees(totalOf(picks))} · Choose a time`}
            onPress={() => open({ name: 'book', picks, salon })}
          />
        </Footer>
      )}
      {choosing && (
        <ChooseSheet
          doers={doers(choosing)}
          onAdd={(pick) => {
            setPicks([...picks, pick])
            setChoosing(undefined)
          }}
          onClose={() => setChoosing(undefined)}
          service={choosing}
        />
      )}
    </>
  )
}

/** The price, extras and person for one service. */
function ChooseSheet({ service, doers, onAdd, onClose }: { service: ServiceDto; doers: StaffDto[]; onAdd: (pick: Choice) => void; onClose: () => void }) {
  const [optionId, setOption] = useState(service.options[0]!.id)
  const [addonIds, setAddons] = useState<string[]>([])
  const [staff, setStaff] = useState<StaffDto | null>(null)
  const pick: Choice = { addonIds, optionId, service, staff }
  const extra = (level: StaffDto['level']) => (level === 'junior' ? 0 : service.levelExtraPaise[level])
  return (
    <Sheet
      footer={<Button icon={icons.plus} label={`Add · ${isFromPrice(pick) ? 'from ' : ''}${rupees(priceOf(pick))}`} onPress={() => onAdd(pick)} />}
      onClose={onClose}
      title={service.name}
    >
      <View accessibilityRole="radiogroup">
        <Words style={text.strong}>Choose one</Words>
        {service.options.map((option) => (
          <Option key={option.id} label={option.label} on={option.id === optionId} onPress={() => setOption(option.id)} price={rupees(option.pricePaise)} role="radio" />
        ))}
      </View>
      {service.addons.length > 0 && (
        <View>
          <Words style={text.strong}>Extras</Words>
          {service.addons.map(({ id, label, pricePaise }) => (
            <Option
              key={id}
              label={label}
              on={addonIds.includes(id)}
              onPress={() => setAddons(addonIds.includes(id) ? addonIds.filter((one) => one !== id) : [...addonIds, id])}
              price={`+ ${rupees(pricePaise)}`}
              role="checkbox"
            />
          ))}
        </View>
      )}
      <View accessibilityRole="radiogroup">
        <Words style={text.strong}>Who should do it?</Words>
        <Option label="Anyone who is free" on={!staff} onPress={() => setStaff(null)} role="radio" />
        {doers.map((one) => (
          <Option
            key={one.id}
            label={[one.name, levelNames[one.level], genderNames[one.gender]].filter(Boolean).join(' · ')}
            on={staff?.id === one.id}
            onPress={() => setStaff(one)}
            role="radio"
            {...(extra(one.level) ? { price: `+ ${rupees(extra(one.level))}` } : {})}
          />
        ))}
      </View>
      <Words style={text.small}>{nameOf(pick)} · about {duration(minutesOf(pick))}</Words>
    </Sheet>
  )
}

const styles = themed(() => ({
  photo: { alignItems: 'center', aspectRatio: 2, backgroundColor: color.field, borderRadius: 18, justifyContent: 'center', width: '100%' },
  face: { alignItems: 'center', backgroundColor: color.field, borderRadius: 22, height: 44, justifyContent: 'center', width: 44 },
  shrink: { flexShrink: 1 },
  price: { color: color.text, fontWeight: '600' },
  add: { borderColor: color.brand, borderRadius: 14, borderWidth: 1.5, justifyContent: 'center', minHeight: 40, paddingHorizontal: 16 },
  added: { backgroundColor: color.brand },
  addText: { color: color.brand, fontWeight: '700' },
  addedText: { color: color.white },
}))
