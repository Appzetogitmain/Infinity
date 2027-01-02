# Remaining things

Everything we left for later, in one list. The files in this folder say how each area stands; this one says what still has to be done.

**How to use it**

- Leave something out, skip a test or put off a decision: add a line here, in the same commit.
- Finish it: delete the line, and write it in the log of that area's file.
- Say what is missing and who can do or decide it. No secrets, customer data or server addresses: this repository is public.

Filled so far: Warehousing, Pet Care, Healthcare, the order tracking of Food, and what both need from shared code. The other modules still list theirs under **Next** and **Blocked** in [their own files](modules/); their developers add them here.

## Warehousing (M09)

Before it goes live:

- [ ] The PM approves the flows and answers the [open questions](../modules/OPEN_QUESTIONS.md)
- [ ] Ankit reviews the shared changes: the tables, and payments for partners in core
- [ ] Switch off the two approved "TEST Godown" warehouses in the admin panel, or real sellers can find them
- [ ] The server team deploys the server **with its worker**. Without the worker no storage day is counted and no monthly invoice is written. Release the Vendor app after it
- [ ] Put the Google Play address of the Vendor app in `vendorAppLink` (`apps/customer-app/src/modules/warehousing/index.tsx`) once it is published, then build a new Customer app

Found while testing on 2027-01-02, to decide or fix:

- [ ] The seller can release an order that the warehouse put on hold
- [ ] Goods that were refused at a transfer and got lost on the way back have no ending, and a return stays open when its damaged stock was corrected away
- [ ] An arrival can be announced for a zone that is too warm for the product. It is only noticed when the goods are put away
- [ ] A stock count cannot be cancelled, and its bins stay locked until it is finished
- [ ] Decide whether the notice period of a contract is enforced, and how damaged goods leave the building

Not tested:

- [ ] The app on a real phone: camera, Bluetooth scanner, and a real loss of connection
- [ ] A real online payment with Razorpay
- [ ] An invoice of a full month
- [ ] A real temperature sensor. The address for its readings is ready

Not built:

- [ ] Dark stores for Grocery. Ankit first decides how one module hands an order to another
- [ ] GST on invoices, and Infinity's commission. The PM or Ankit decides the rates
- [ ] Orders by API. CSV files work
- [ ] Reading a product barcode with the camera. The camera reads our QR labels; barcodes are typed or scanned with a Bluetooth scanner
- [ ] Card and UPI in the app. It pays from the balance; card and UPI are on the web

Known problem:

- [ ] If the login ends while scans wait on the phone, logging out removes them

## Pet Care (M08)

- [ ] Follow the [test guide](../modules/M08-pet-care-testing.md) on real phones, with an online payment, a walk and a trip
- [ ] Try the push messages on a phone. They need the Firebase service account in the developer panel
- [ ] Reminders before a visit, a vaccination or an adoption follow-up
- [ ] Photos and tracking in the Vendor app on iOS
- [ ] Pet Care words in the language lists of the Vendor app. Farm vets see English until then
- [ ] Decisions: helpline number, travel fee, a lawyer for the insurance texts, how long adoption answers are kept, and a vet who confirms the needed vaccinations
- [ ] Ankit looks at the shared files Pet Care changed. They are listed in [its file](modules/M08-pet-care.md)
- [ ] An insurance contact shows as ₹0 in the push to the partner
- [ ] Notes of a farm vet that were not sent are lost when the login ends

Found while testing on 2027-01-02, to decide or fix:

- [ ] Before going live: the 32 "(Demo)" partners and "TEST Paws" are approved on the live site. Switch them off in the admin panel
- [ ] A confirmed booking or stay whose day has passed stays "Confirmed" for ever when nobody acts
- [ ] The cancel limit is not saved with an order, so changing it in Prices & Rules changes orders already made (needs a column)
- [ ] The Vendor app refuses amounts of ₹1,00,000 and more
- [ ] A photo session stays open when the owner never chooses, and the stock does not come back when an admin ends a return

## Taxi (M01)

Found while testing on 2027-01-02, to decide or fix:

- [ ] Before going live: real prices for Indore, and the test rental vehicles off
- [ ] Five wrong delivery codes lock a parcel for good, and only support can help
- [ ] A confirmed rental without an advance is never released when nobody comes
- [ ] Decide whether the captain may end a trip far from the drop, and whether the captain's share is also taken from tax and platform fee
- [ ] The boosted prices in the Customer app do not know the maximum that the admin set (shared)
- [ ] Not tested: the admin pages, a second captain taking over on two phones, and a real online payment

## Healthcare (M06)

Before it goes live:

- [ ] Read the new cases of `tests/healthcare.int.test.ts` on GitHub. The admin report was tried on `infinity_dev`
- [ ] Try the booking form, the arrival code and a prescription with the test phones. The medical part needs `HEALTHCARE_RECORDS_ENABLED`, which also switches it on for the live site
- [ ] Decide how long prescriptions are kept. Now nothing deletes them
- [ ] Open History & Earnings in the Vendor app on a phone, also with a commission above 0
- [ ] Try a coupon and a withdrawal with the test phones. The admin pages were only opened with stand-in answers
- [ ] GST is not calculated, so there is no tax page. The PM decides if it is needed
- [ ] Name who signs off the compliance, also for online consultation and medical records. Until then `HEALTHCARE_RECORDS_ENABLED` stays off. The card itself is shown from the next Customer app build, as Ankit decided on 2027-01-02
- [ ] The head reviews the contracts, `healthcare.prisma`, the relation on `Order`, `CallRoom.tsx`, `ChatRoom.tsx`, the camera change in both photo pickers and the job `healthcare.sweep`
- [ ] The PM confirms the scope, the ways to pay and the refund rules
- [ ] Push, and read the result of `tests/healthcare.int.test.ts` on GitHub. It has never run
- [ ] The server team applies the three Healthcare migrations to `infinity_dev` after a backup
- [ ] Open an Agora account and save its App ID and certificate in the developer panel. Agora is paid by the minute
- [ ] Name Agora, the camera, the microphone and medical records in the privacy policy and in the data safety form of Google Play

Not tested:

- [ ] The wide banner on the first page: upload one in the admin panel, with and without words, and look at a small phone
- [ ] Everything on phones: booking, a video and an audio call, a chat, an ambulance call, a visit at home, a check-up, records
- [ ] Whether the screen stays on during a call
- [ ] Laundry in the Customer app on a phone: change the address from the home page, the cart and an order with the new location page
- [ ] Taking a photo in the profile, Laundry, Pet Care and the Vendor sign-up, because the camera now asks for permission
- [ ] An iOS build

Not built:

- [ ] A push for each new chat message. Now only the first message of the clinic sends one, and an open chat asks every 4 seconds
- [ ] Deleting a chat. Compliance first decides how long the messages are kept
- [ ] A signature of the doctor on a prescription. Now the clinic confirms that the doctor approved it. Ask the compliance if that is enough, and which medicines may not be prescribed online
- [ ] Check the phone number of the patient with a code, and only online payment for customers who often do not come
- [ ] PDF records from the phone: the server takes them, the Customer app can only send photos
- [ ] Care for several days or weeks in one booking. Now each visit is booked by itself
- [ ] Taking the samples of a check-up at home, and sending the result in the app
- [ ] Ambulances with a landline number: only 10-digit mobile numbers are taken
- [ ] Change the opening hours of an approved clinic in the Vendor app: the API can, the app has no page
- [ ] Move an appointment to another time. Now: cancel and book again
- [ ] A doctor who works at two clinics is two entries, so both can be booked at the same time

## Beauty (M11): admin money

- [ ] Read the new cases of `tests/beauty.int.test.ts` on GitHub. The admin report was tried on `infinity_dev`
- [ ] Try a coupon and a withdrawal with the test phones. The admin pages were only opened with stand-in answers
- [ ] GST is not calculated, so there is no tax page. The PM decides if it is needed

## Captain Wallet

- [ ] Laundry captain pay and cash are not booked into the captain wallet, so the cash limit and withdrawals leave them out. The Laundry developer and Shubham decide
- [ ] Run the migration `20270107090000_captain_wallet` with the next deploy, by the server team
- [ ] Try the Earnings screen of the Captain app on a real phone

## Captain app requests

- [ ] The head reviews the shared check that a captain has one job at a time (`backend/src/core/dispatch/busy.ts`)
- [ ] Try the Requests tab on a real phone, with several requests at once and with the card over other apps in Rides and in Delivery

## Grocery (M03)

- [ ] Sellers cannot ask for their money until an admin adds a method on Withdrawal Methods. An admin can record a payout on Seller Settlements meanwhile

## Food (M02): order tracking

- [ ] Try it on real Android and iOS phones with Google's map: pulling and settling, moving the map inside the page, the rounded corners, and a real rider
- [ ] The road of a leg is kept in the memory of the API. With more than one API process it has to move to Redis
- [ ] Decide on and build: chat with the rider, delivery instructions after ordering, and paying a cash order online

## Food (M02): dashboard

- [ ] Look at it with the real numbers of the server: it was checked with sample data only
- [ ] The list of orders in the window of an order box shows every zone, also when a zone is chosen
- [ ] Profit on the dashboard is what each order leaves after the restaurant, the delivery partner and GST on the platform fee. The owner has to say whether other costs, such as payment gateway fees, should come off too
- [ ] An address has no area name, so the best areas of a zone are pincodes, named after restaurants of the same pincode
- [ ] An order does not save the time the customer was promised, so "late" uses the restaurant's cooking time of today. Saving it on the order needs a database change
- [ ] Delivery time is a plain average, so one order that was left open for a day makes it very high

## Food (M02): delivery zones

- [ ] Draw the first zone in Food > Delivery Zones. The live site shares the database, so it limits the live restaurant list at once
- [ ] Deploy, so the live server refuses orders outside the zones, then try it on a phone with a real zone
- [ ] The new zone screens were tried in a browser with made-up answers: save, change and delete one real zone. The live site shares the database, so an active zone limits it at once.
- [ ] CityFood's radius and unit of a zone are not there: Infinity stores only the boundary, so they need a database change.
- [ ] The maps use the server Maps key. Save a second key for browsers, limited to our website, in the developer panel.

## Staff roles (Global > Staff)

- [ ] Deploy before giving anyone a module admin login: the live server does not limit them yet, and it uses the same accounts, so such a login opens everything there
- [ ] Try a real module admin login once after the deploy. So far tested with pretend admins only
- [ ] A role can tick only some page groups of a module, but the ticks are not applied: the admin gets the whole module
- [ ] A Food admin still sees customers and delivery partners (read only) on the Food dashboard, and can edit the documents asked of delivery partners under Food > Sign-up Documents. Ankit or the head decides if this should be closed

## Shared code and database

- [ ] Withdrawals for partners. A warehouse partner cannot take out what it earned. Ankit decides
- [ ] SMS with our own words
- [ ] Database connections ran out for a moment on 2026-12-29. The limit is 100, and the live site shares it. Ankit decides on a higher limit or a time after which unused ones close
- [ ] The database has the migration `20270107090000_food_takeaway`, but `main` does not. Whoever made it pushes it
- [ ] Decide what happens to the test data of Warehousing and Pet Care in `infinity_dev`
