import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import type { BeautyReviewDto, PlanDto, SalonDto, ServiceDto, StaffDto } from '@shared/contracts/beauty'
import { rupees } from '../../kit/format'
import { dateOf, duration, initialsOf, levelNames, minutesOf, percent, servesNames, showDay } from './model'
import { Icon, Label, Photo, Press, Words, box, color, icons, serif, text, useWide } from './parts'

/** The parts of the page of one salon. */

/** The package that saves most, as a pass. It is the one dark thing on the page. */
export function Pass({ plans, onPress }: { plans: PlanDto[]; onPress: () => void }) {
  const saving = ({ worthPaise, pricePaise }: PlanDto) => (worthPaise ? (worthPaise - pricePaise) / worthPaise : 0)
  const best = plans.reduce((a, b) => (saving(b) > saving(a) ? b : a))
  const others = plans.length - 1
  return (
    <Press accessibilityHint="Opens the packages" onPress={onPress} style={styles.pass}>
      <View style={styles.passMain}>
        <Words style={styles.passName}>{best.name}</Words>
        <Words style={styles.passNote}>
          {best.discountBps > 0 ? `Also ${percent(best.discountBps)} off other services, for ${best.validDays} days` : `Use it within ${best.validDays} days`}
        </Words>
        <Words style={styles.passMore}>{others ? `View all ${plans.length} packages` : 'View package'}</Words>
      </View>
      <View style={styles.tear}>
        <View style={[styles.hole, styles.holeTop]} />
        <View style={styles.dash} />
        <View style={[styles.hole, styles.holeEnd]} />
      </View>
      <View style={styles.passPrice}>
        {best.worthPaise > best.pricePaise && <Label style={styles.passOld}>{rupees(best.worthPaise)}</Label>}
        <Label style={styles.passNow}>{rupees(best.pricePaise)}</Label>
      </View>
    </Press>
  )
}

/** One service of the menu. The button sits on the photo, or alone when there is none. */
export function ServiceCard({ service, services, salon, canBook, isPicked, isFull, onPress }: {
  service: ServiceDto
  services: ServiceDto[]
  salon: SalonDto
  canBook: boolean
  isPicked: boolean
  isFull: boolean
  onPress: () => void
}) {
  // The photo leaves enough room for the words on a small phone.
  const wide = useWide()
  const side = Math.min(118, Math.round(wide * 0.28))
  const from = Math.min(...service.options.map(({ pricePaise }) => pricePaise))
  const minutes = Math.min(...service.options.map(({ id: optionId }) => minutesOf({ addonIds: [], optionId, service })))
  const parts = service.comboOf.map((part) => services.find((one) => one.id === part)?.name).filter(Boolean)
  const notes = [
    parts.length > 0 && `Includes ${parts.join(', ')}`,
    salon.serves === 'all' && service.forWhom !== 'all' && servesNames[service.forWhom],
    service.advanceBps > 0 && `${percent(service.advanceBps)} is paid when booking`,
  ].filter((note) => typeof note === 'string')
  const about = (
    <>
      {service.description ? <Words style={styles.note}>{service.description}</Words> : null}
      {notes.map((note) => <Words key={note} style={styles.note}>{note}</Words>)}
    </>
  )
  // There the words stand under the photo, over the whole card.
  const isSmall = wide < 360
  return (
    <View style={styles.service}>
      <View style={styles.serviceTop}>
        <View style={styles.serviceText}>
          <Words style={styles.serviceName}>{service.name}</Words>
          <View style={styles.priceRow}>
            <View style={styles.time}>
              <Icon size={15} source={icons.clock} tint={color.gold} />
              <Label style={styles.minutes}>{duration(minutes)}</Label>
            </View>
            <Label style={styles.price}>{service.options.length > 1 ? 'From ' : ''}{rupees(from)}</Label>
          </View>
          {!isSmall && about}
          {salon.offersHome && service.isAtHome && (
            <View style={styles.home}>
              <Icon size={13} source={icons.house} tint={color.brand} />
              <Label style={styles.homeText}>At home too</Label>
            </View>
          )}
          {service.needsPatchTest && (
            <View style={styles.warn}>
              <Icon size={14} source={icons.info} tint={color.goldInk} />
              <Words style={styles.warnText}>Needs a patch test at the salon before</Words>
            </View>
          )}
        </View>
        <View style={service.image ? { height: side, width: side } : styles.side}>
          {service.image ? <Photo icon={icons.store} style={[styles.servicePhoto, { height: side, width: side }]} uri={service.image} /> : null}
          {canBook ? (
            <Press
              accessibilityLabel={isPicked ? `Remove ${service.name}` : `Add ${service.name}`}
              bounce
              disabled={!isPicked && isFull}
              hitSlop={6}
              onPress={onPress}
              style={[styles.add, service.image ? styles.addOnPhoto : null, isPicked && styles.added]}
            >
              {!isPicked && <Icon size={14} source={icons.plus} tint={color.goldOn} />}
              <Label style={[styles.addText, isPicked && styles.addedText]}>{isPicked ? 'Remove' : 'Add'}</Label>
            </Press>
          ) : (
            <Label style={[text.small, service.image ? styles.notNow : null]}>Not now</Label>
          )}
        </View>
      </View>
      {isSmall && (service.description !== '' || notes.length > 0) && <View style={styles.under}>{about}</View>}
    </View>
  )
}

export const People = ({ staff }: { staff: StaffDto[] }) => (
  <View style={styles.part}>
    <Label accessibilityRole="header" style={styles.h2}>Team</Label>
    <ScrollView contentContainerStyle={styles.people} horizontal showsHorizontalScrollIndicator={false} style={styles.bleed}>
      {staff.map((one) => (
        <View key={one.id} style={styles.person}>
          {one.photo ? (
            <Photo icon={icons.person} style={styles.face} uri={one.photo} />
          ) : (
            <View style={[styles.face, styles.noFace]}><Label style={styles.initials}>{initialsOf(one.name)}</Label></View>
          )}
          <Words style={styles.personName}>{one.name}</Words>
          <Label style={text.small}>{levelNames[one.level]}</Label>
          {one.about ? <Words style={text.small}>{one.about}</Words> : null}
        </View>
      ))}
    </ScrollView>
  </View>
)

export function Reviews({ reviews, salon, today }: { reviews: BeautyReviewDto[]; salon: SalonDto; today: string }) {
  const [all, setAll] = useState(false)
  return (
    <View style={styles.part}>
      <View style={box.between}>
        <Label accessibilityRole="header" style={styles.h2}>Reviews</Label>
        <Label style={styles.minutes}>{salon.rating.toFixed(1)} out of 5</Label>
      </View>
      {(all ? reviews : reviews.slice(0, 3)).map((review, i) => (
        <View key={review.id} style={[styles.review, i > 0 && styles.line]}>
          <View style={box.between}>
            <Words style={[styles.personName, styles.shrink]}>{review.customerName}</Words>
            <Label style={text.small}>{showDay(dateOf(review.createdAt), today)}</Label>
          </View>
          <View accessibilityLabel={`${review.rating} of 5 stars`} accessible style={styles.stars}>
            {[1, 2, 3, 4, 5].map((n) => <Icon key={n} size={13} source={icons.star} tint={n <= review.rating ? color.star : color.edge} />)}
          </View>
          {review.comment ? <Words style={styles.comment}>{review.comment}</Words> : null}
        </View>
      ))}
      {reviews.length > 3 && !all && (
        <Press onPress={() => setAll(true)} style={styles.allReviews}><Label style={styles.allText}>Show all {reviews.length} reviews</Label></Press>
      )}
    </View>
  )
}

const HOLE = 16
const styles = StyleSheet.create({
  pass: { backgroundColor: color.deep, borderRadius: 16, flexDirection: 'row', marginBottom: 6, overflow: 'hidden' },
  passMain: { flex: 1, gap: 4, paddingLeft: 18, paddingVertical: 18 },
  passName: { color: color.white, fontSize: 16.5, fontWeight: '700', lineHeight: 22 },
  passNote: { color: '#C4D9CC', fontSize: 13, lineHeight: 18 },
  passMore: { color: color.goldOn, fontSize: 13.5, fontWeight: '700', marginTop: 8 },
  tear: { alignItems: 'center', width: HOLE * 2 },
  hole: { backgroundColor: color.cream, borderRadius: HOLE / 2, height: HOLE, position: 'absolute', width: HOLE },
  holeTop: { top: -HOLE / 2 },
  holeEnd: { bottom: -HOLE / 2 },
  dash: { borderColor: '#FFFFFF4D', borderLeftWidth: 1.5, borderStyle: 'dashed', flex: 1, marginVertical: HOLE },
  passPrice: { alignItems: 'flex-end', justifyContent: 'center', paddingRight: 18 },
  passOld: { color: '#C4D9CC', fontSize: 13, textDecorationLine: 'line-through' },
  passNow: { color: color.white, fontSize: 21, fontWeight: '700' },

  line: { borderTopColor: color.edge, borderTopWidth: 1 },
  service: { backgroundColor: color.white, borderColor: color.edge, borderRadius: 14, borderWidth: 1, boxShadow: '0px 2px 6px #5C46141F', gap: 10, padding: 14 },
  serviceTop: { flexDirection: 'row', gap: 14 },
  under: { gap: 6 },
  serviceText: { flex: 1, gap: 6 },
  serviceName: { color: color.text, fontSize: 16.5, fontWeight: '700', lineHeight: 22 },
  priceRow: { alignItems: 'center', columnGap: 12, flexDirection: 'row', flexWrap: 'wrap', rowGap: 3 },
  time: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  price: { color: color.deep, fontSize: 15, fontWeight: '700' },
  minutes: { color: color.sub, fontSize: 13.5 },
  note: { color: color.sub, fontSize: 13.5, lineHeight: 19 },
  home: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  homeText: { color: color.brand, fontSize: 12.5, fontWeight: '600' },
  warn: { alignItems: 'center', alignSelf: 'flex-start', backgroundColor: color.sand, borderRadius: 7, flexDirection: 'row', gap: 6, paddingHorizontal: 8, paddingVertical: 5 },
  warnText: { color: color.goldInk, flexShrink: 1, fontSize: 12.5, fontWeight: '600', lineHeight: 17 },
  side: { justifyContent: 'center' },
  servicePhoto: { alignItems: 'center', backgroundColor: color.field, borderRadius: 12, justifyContent: 'center' },
  add: { alignItems: 'center', backgroundColor: color.deep, borderColor: color.gold, borderRadius: 9, borderWidth: 1.5, flexDirection: 'row', gap: 5, height: 36, justifyContent: 'center', minWidth: 76, paddingHorizontal: 10 },
  addOnPhoto: { bottom: 7, position: 'absolute', right: 7 },
  added: { backgroundColor: color.white },
  addText: { color: color.white, fontSize: 14, fontWeight: '700' },
  addedText: { color: color.goldInk },
  notNow: { backgroundColor: color.white, borderRadius: 7, bottom: 7, paddingHorizontal: 8, paddingVertical: 4, position: 'absolute', right: 7 },
  allText: { color: color.goldInk, fontSize: 14, fontWeight: '700' },

  part: { gap: 14, paddingTop: 34 },
  h2: { ...serif, color: color.text, fontSize: 22 },
  bleed: { flexGrow: 0, marginHorizontal: -20 },
  people: { gap: 14, paddingHorizontal: 20 },
  person: { gap: 2, width: 112 },
  face: { alignItems: 'center', backgroundColor: color.field, borderRadius: 14, height: 124, justifyContent: 'center', marginBottom: 6, width: 112 },
  noFace: { backgroundColor: color.sand },
  initials: { color: color.goldInk, fontSize: 30, fontWeight: '600' },
  personName: { color: color.text, fontSize: 14.5, fontWeight: '600', lineHeight: 19 },
  shrink: { flexShrink: 1 },
  review: { gap: 6, paddingVertical: 14 },
  stars: { flexDirection: 'row', gap: 2 },
  comment: { color: color.text, fontSize: 14, lineHeight: 21 },
  allReviews: { alignItems: 'center', borderColor: color.edge, borderRadius: 12, borderWidth: 1, height: 46, justifyContent: 'center' },
})
