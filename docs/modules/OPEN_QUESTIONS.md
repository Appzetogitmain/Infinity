# Open questions

Each question must be answered before work on that module starts. Write the answer and date under it.

## M01: Mobility & Transport

- [x] Who owns fare/pricing rules (base fare, surge, outstation per-km)?
  - 2026-12-24: our admins. They set every taxi fare in the Taxi section of the admin panel, including the parcel fee. The delivery fee of Food stays on its own page.
  - 2026-12-29: captain commission is set in Global > Captain Commission: rides keep a commission for each vehicle fare, and deliveries have one rule for all services. Later that day Ride Commission moved to the Taxi menu; delivery commission stays in Global.
- [x] Driver KYC, licence and vehicle document verification: in-house or vendor?
  - 2026-12-23: in-house. Our admin team checks documents by hand at first.
- [x] Which mobility sub-categories are in MVP (suggest Mini Cab + Bike + Auto first)?
  - 2026-12-23: Mini Cab, Bike and Auto. Deliveries come later.
- [x] One Driver app or a separate app for deliveries?
  - 2026-12-24: one app, rides first. An admin approves a driver for each service, so food deliveries can be added later.
  - 2026-12-28: changed. An admin approves the captain once; the captain switches rides, outstation, parcel, Food and Grocery delivery on and off in the Captain app.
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

- [x] Are prescriptions and records stored by us or only linked from partner systems?
  - 2026-12-29: neither in the first release. No prescription or record is stored. To be decided again after compliance is clear. Told by the healthcare developer.
  - 2026-12-29, later: the customer can store their own records with us, encrypted. It is built but switched off on the server, and stays off until the compliance is signed off. Told by the healthcare developer.
  - 2026-12-31: Shubham asked for details from the patient and prescriptions of the doctor. Both are built with the same switch, and stay off until the compliance is signed off.
- [x] Which medical features are in scope for MVP? (Suggest discovery + appointment booking only)
  - 2026-12-29: discovery and appointment booking, with checked doctor registrations and emergency numbers. Told by the healthcare developer. The PM still has to confirm it.
  - 2026-12-29, later: also online consultation (video and audio with Agora), care at home, check-up packages and medical records. Told by the healthcare developer. The PM still has to confirm it.
- [ ] How long are the messages of a chat consultation kept, and may the customer delete them?
  - 2026-12-30: not decided. They are kept, encrypted. The chat is switched off until the compliance is signed off.
- [ ] Compliance sign-off owner and timeline?
  - 2026-12-29: not decided. The module stays hidden from customers until somebody signs off.
  - 2027-01-02, Ankit: show the module to customers now. Who signs off is still not decided, and medical records stay off.

## M07: Fitness & Sports

- [x] Are gym memberships sold by us (payments) or only listed?
  - Sold in the app, as the developer was told on 2026-12-26. The PM still has to confirm it.
- [x] Who owns progress/assessment data and is it shared with trainers?
  - 2026-12-28: the customer. Trainers read it and add to it only while the customer shares it, as the brief of that day says. The PM still has to confirm it.

## M08: Pet Care & Animal Services

- [x] Is pet food a marketplace (multi-seller) or single-brand inventory?
  - 2026-12-26: multi-seller, as the PRD suggests. Sellers offer their price and stock on a shared product record. Told by the pet care developer.
- [x] Insurance: referral link only or a licensed distribution flow?
  - 2026-12-26: follow the PRD, so referral only. We show the partner's information and pass on contact details with consent. No payment in our app. Told by the pet care developer.
- [x] When does the owner pay for a visit, grooming or a walk? The PRD does not say.
  - 2026-12-26: online after the partner confirms, or cash at the visit. Told by the pet care developer.
- [x] What is refunded when the owner cancels less than 6 hours before a service? The PRD gives only "full refund" for more than 6 hours.
  - 2026-12-26: everything except the visit fee, the same as for a pet refused for safety. Told by the pet care developer.
- [x] What is refunded when the owner does not come (no-show)? The PRD does not say.
  - 2026-12-28: the same as a late cancel. Told by the pet care developer.
- [x] Who sets the price of a walk? A walk is offered to several walkers before one takes it, so it needs one price.
  - 2026-12-28: our admins, as for taxi fares. Told by the pet care developer.
- [x] Release 2, step 7: which vaccinations must be valid for boarding and daycare? The PRD says only "valid vaccination".
  - 2026-12-28: rabies for dogs and cats, and a partner may ask for more. Told by the pet care developer. A vet has not confirmed the list yet.
- [x] Release 2, step 9: a weekly payment of a long stay is not made. What happens to the pet?
  - 2026-12-28: remind the owner for 2 days, then our team calls. The pet stays in care, and the partner is still paid for each night. Told by the pet care developer.
- [x] Release 2, step 9: how long is the grace time at pickup, and what does being late cost?
  - 2026-12-28: 1 hour, then a fee the partner sets, and one night after closing time if there is space. Told by the pet care developer.
- [x] Release 2, step 9: who pays the vet in an emergency?
  - 2026-12-28: the partner pays up to the owner's limit and adds it to the bill with the receipt. Above the limit the owner must agree first. Told by the pet care developer.
- [x] Release 2, step 9: the PRD lets the owner confirm the return. What if they never do?
  - 2026-12-28: the stay completes by itself after 24 hours. Told by the pet care developer.
- [x] Release 2, step 11: what is given back for unused days or lessons of a pack?
  - 2026-12-28: before the end date, the unused ones at the price paid for each. After it, nothing. Told by the pet care developer.
- [x] Release 2, step 11: the PRD has no status flow for buying a pack.
  - 2026-12-28: awaiting_payment → active → finished, with cancelled and expired. Told by the pet care developer.
- [x] Release 2, step 13: may trainers upload homework videos? They take much room on our server.
  - 2026-12-28: first written homework, photos and a link to a video. Told by the pet care developer.
- [x] Release 2, step 11: whose fault costs the time of a pack?
  - 2026-12-28: when the partner cancels, does not answer or does not come, the owner keeps the day or lesson and gets at least 14 more days. Told by the pet care developer.
- [x] Release 2, step 12: a sitter cannot go on. What happens?
  - 2026-12-28: that sitter names another one, who agrees first, and then the owner. Without a new one the owner ends it and gets back every visit that was not done. Told by the pet care developer.
- [x] Release 2, step 12: until when can the owner report damage?
  - 2026-12-28: 7 days after the end. Our team settles it out of the pay of the sitter. Told by the pet care developer.
- [x] Release 2, step 13: what does a missed lesson cost?
  - 2026-12-28: the first in a plan nothing, then each uses one lesson. The number is a setting. Told by the pet care developer.
- [x] Food: what if the seller packs and never sends, or never answers a return?
  - 2026-12-28: cancelled with a full refund after 7 days; a return is approved after 3 days without an answer, and paid back after 14 more. Told by the pet care developer.
- [x] Food: who pays for sending a return?
  - 2026-12-28: the buyer, unless it was damaged or wrong. Told by the pet care developer.
- [x] Transport: Driver app or Vendor app?
  - 2026-12-28: the Vendor app, as a Pet Care partner, until the dispatch of core knows pet tags (X-12). Told by the pet care developer.
- [x] Transport: how is the fare made?
  - 2026-12-28: base price and price per km, set by our admins, for the straight line times 1.3, shown before ordering. Bringing the pet back costs the way once more. Told by the pet care developer.
- [x] Photography: how much is paid before?
  - 2026-12-28: 30% within 24 hours after the yes. When the pet does not take part: a free second try, or half of the price back. Told by the pet care developer.
- [x] Photography: how long are the photos kept?
  - 2026-12-28: 365 days after the delivery, with a warning 14 days before. Told by the pet care developer.
- [x] Adoption: how many applications, and is there an identity check?
  - 2026-12-28: at most 10 open ones for each customer. No identity paper: the applicant confirms being an adult. Told by the pet care developer.
- [x] Insurance: how long is a contact kept?
  - 2026-12-28: 180 days, then the details are deleted. Withdrawing deletes them at once. Told by the pet care developer.
- [ ] Farm animals: is the helpline number 1962 right in every state where we work?
- [ ] Farm animals: a visit is refused because it is not safe. Is keeping the travel fee as well as the visit fee right? The PRD says only the visit fee. Built with both.
- [ ] Insurance: a lawyer has to read the consent and the general words.
- [ ] Adoption: how long may answers of people who were not chosen be kept? The shelter does not see them any more, but they are not deleted yet.

## M09: Warehousing & Fulfilment

- [x] Is WMS functionality needed in MVP or only order-level tracking?
  - 2026-12-29, the developer: a full warehouse system, with receiving, bins, stock, picking, packing and dispatch. **The PM still has to approve this.**
- [x] Warehouse operator (our own staff vs partner warehouses) affects roles and permissions.
  - 2026-12-29, the developer: both. A partner warehouse has an owner. A warehouse of Infinity has none and is run by its managers. **The PM still has to approve this.**
- [ ] Partners cannot withdraw their Infinity balance. How does a seller get a returned deposit to the bank? Today it can only pay the next deposit or invoice. A warehouse partner cannot take out what it earned either.
- [ ] Is GST added to storage invoices, and who issues them: the warehouse or Infinity? Today they show no tax.
- [ ] Does Infinity take a commission from storage invoices? Today a partner warehouse gets all of it.
- [ ] Is a transfer between two warehouses charged? Today it is free.
- [ ] Is there a higher rate when a renter stays too long? Today the normal rate goes on.
- [ ] Dark stores: how does a Grocery order reach a warehouse, and which time is promised?

## M10: B2B Procurement

- [x] Is payment handled on platform (escrow/credit terms) or off-platform?
  - 2026-12-29: on the platform, online or by bank transfer to Infinity, after the supplier accepts. The supplier gets the money when the buyer confirms the delivery. Credit comes later.
- [x] Enterprise contract pricing: custom per buyer or tiered list?
  - 2026-12-29: the same quantity slabs for everyone. A special price is agreed in a request for quotation.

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

- [x] Is pricing per item, per kg or both?
  - 2026-12-29: both, and also by pair, area, seat, panel, hour, package or a price after inspection. The shop chooses for each service (operating guide of Laundry, page 6).
- [x] Lifestyle concierge: scope and who fulfils non-laundry errands?
  - 2026-12-29: a professional of an approved shop, for an exact task with a spending limit, receipts and proof. A shop declines what it does not support (operating guide of Laundry, page 18).
