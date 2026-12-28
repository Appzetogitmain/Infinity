# Open questions

Each question must be answered before work on that module starts. Write the answer and date under it.

## M01: Mobility & Transport

- [x] Who owns fare/pricing rules (base fare, surge, outstation per-km)?
  - 2026-12-24: our admins. They set every taxi fare in the Taxi section of the admin panel, including the parcel fee. The delivery fee of Food stays on its own page.
- [x] Driver KYC, licence and vehicle document verification: in-house or vendor?
  - 2026-12-23: in-house. Our admin team checks documents by hand at first.
- [x] Which mobility sub-categories are in MVP (suggest Mini Cab + Bike + Auto first)?
  - 2026-12-23: Mini Cab, Bike and Auto. Deliveries come later.
- [x] One Driver app or a separate app for deliveries?
  - 2026-12-24: one app, rides first. An admin approves a driver for each service, so food deliveries can be added later.
- [x] Cash only, or online payment too?
  - 2026-12-24: online payment too, with Razorpay, built in core for every module.

## M02: Food & Dining

The first version is built with temporary answers. See [M02](M02-food.md#open-questions). They still need a decision.

- [ ] Is cloud kitchen a separate brand entity under one restaurant?
- [ ] Delivery: own fleet or aggregator partners?
- [ ] Refund and cancellation policy by order stage?

## M03: Grocery & Daily Needs

- [ ] Quick commerce promise: 10-min or scheduled slots? This drives architecture.
- [ ] Owned inventory (margin) vs marketplace merchants: both in MVP?
- [ ] Catalog source: vendor CSV upload, API sync or manual entry?

## M04: Home Service

- [ ] Are professionals employees or independent partners (affects payouts and onboarding)?
- [ ] Quote-based services (painting, shifting): is there an estimate flow?

## M05: Repairs & Maintenance

- [ ] Is the diagnostic/inspection charge refundable on approval of repair?
- [ ] Do we track the customer device by IMEI/serial number?

## M06: Healthcare & Medical

- [ ] Are prescriptions and records stored by us or only linked from partner systems?
- [ ] Which medical features are in scope for MVP? (Suggest discovery + appointment booking only)
- [ ] Compliance sign-off owner and timeline?

## M07: Fitness & Sports

- [ ] Are gym memberships sold by us (payments) or only listed?
- [ ] Who owns progress/assessment data and is it shared with trainers?

## M08: Pet Care & Animal Services

- [ ] Is pet food a marketplace (multi-seller) or single-brand inventory?
- [ ] Insurance: referral link only or a licensed distribution flow?

## M09: Warehousing & Fulfilment

- [ ] Is WMS functionality needed in MVP or only order-level tracking?
- [ ] Warehouse operator (our own staff vs partner warehouses) affects roles and permissions.

## M10: B2B Procurement

- [ ] Is payment handled on platform (escrow/credit terms) or off-platform?
- [ ] Enterprise contract pricing: custom per buyer or tiered list?

## M11: Beauty, Salon & Spa

- [x] Are packages prepaid with refund rules?
  - 2026-12-28: yes, packages and memberships are paid before. Who cancels before the last day gets the visits that were not used back in the wallet; after the last day nothing. The salon sets the number of days.
- [x] Home beauty: is travel charge part of the service price?
  - 2026-12-28: no, it is a line of its own. The salon sets the amount (0 is free) and how many km it goes.
- [x] Bridal: how much is paid when booking, and what if the customer cancels?
  - 2026-12-28: the salon sets the advance in percent and until how many days before cancelling is free, for each service. Who cancels later loses the advance to the salon.
- [x] Products: delivery or pickup?
  - 2026-12-28: pickup at the salon only.

## M12: Laundry & Lifestyle

- [ ] Is pricing per item, per kg or both?
- [ ] Lifestyle concierge: scope and who fulfils non-laundry errands?
