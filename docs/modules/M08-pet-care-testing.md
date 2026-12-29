# M08: how to test Pet Care

One list for each later feature. The [spec](M08-pet-care.md) says what each one must do.

**Before you start**

- Without the Pet Care migrations in the database every page shows an error. See the [context file](../context/modules/M08-pet-care.md).
- Log in with the test phones of [DATABASE.md](../DATABASE.md): one in the Customer app, one in the Vendor app. Never use real people.
- The live site uses the same database. Mark what you make as a test, and switch test partners off afterwards.
- A new partner is approved twice. First the sign-up that all modules share: Vendor app, details, Pet Care, papers. Admin: Pet Care, "Vendor App Sign-ups": look at each document and approve it, and only then "Approve partner" can be pressed. Then the Vendor app opens Pet Care: the works of the sign-up are chosen already, send the papers for them. Admin: Pet Care, "Partner Approvals".
- Pickup and drop, or customer and partner, have to be at different places: a trip needs at least 100 m.
- In the admin panel, Prices & Rules: set the walk prices and the transport prices. Without a price nothing is offered.

- Work begins at most 60 minutes before its time. To try a whole visit at once, book a time in the next hour.
- For a second boarding or daycare booking on the same days use a second pet.

## Looking around and the start of a partner

1. Customer without a pet: open Pet Care. Every service shows, and nothing asks for a pet.
2. Open a vet and tap Book. Now the pet is asked for, with four answers. After "Add pet" the booking goes on.
3. The same with a product of the shop ("Add your pet to buy") and with a place of Boarding.
4. A customer with a pet: "All animals" in Vets and in the shop shows also what is not for this pet.
5. New partner: Pet Care opens a welcome page. "Start" asks what you do, then where, and for a vet or an insurance the licence. The name and the address of the sign-up are filled in. No price is asked for.
6. The page then shows the steps: papers, our check, prices. After the approval in the admin panel, "Get ready for customers" leads to the first service, the hours and the spaces.

## Packs of days

1. Partner with daycare: Packs, "Your packs and prices", "Add a pack". Save 10 days with a price.
2. Customer: book one daycare day there, let the partner finish it with a passed trial.
3. Customer: Packs of days, "Buy a pack", choose it, pay. The pack is active and shows its last day.
4. Customer: Daycare, choose a day and the same space. The pack is chosen, the total is ₹0. Send it.
5. Partner: accept. The stay is confirmed at once and says that a pack paid it.
6. Customer: the pack shows one booked day and cannot be cancelled.
7. Partner: check the pet in. The pack has one day less.
8. Customer: cancel the pack. The price of the unused days goes to the wallet.
9. Admin: Packs, open the pack, look at the history.

## Pet sitting

1. Partner with the work "Pet sitting" and an approved police check: Sitting, What you offer, add a visit of 60 minutes.
2. Customer: Pet sitting, choose days, a time and the address, open a sitter, fill in the form with a door code. Partner: the address is not there. Accept. Now both see a phone.
3. Customer: pay. Partner: address, backup contact and vet are there. The way in is not.
4. 30 minutes before the visit: "Show the way in". Customer: the page lists who opened it. After the visit it is gone.
5. Partner: "I am at the door" with the code of the customer. Leave a task open: it asks why. Send note and photo. Customer: the card is there.
6. Partner: "I cannot go on", choose another sitter. Second partner: "Can you take over", yes. Customer: look at them, yes. Only now does the second one see the address, and the first one no longer does.
7. Partner: "Add a vet bill or damage". Customer answers damage. Admin, Sitting, Details: settle it. The money is in the wallet of the customer.
8. With "Key": both confirm giving and getting back. "Yes, all is well" stays grey until the key is back.
9. After the last visit: Partner "Close the sitting", customer "Yes, all is well", then rate. Earnings of each sitter show their own visits.

## Training

1. Partner app, a trainer: Services, add an Assessment and a Lesson with a price for dogs. Set the hours.
2. Customer app: Pet Care, Training, "Book an assessment". Choose the trainer, write what to work on, send.
3. Partner: accept, "The pet is here", Start, Finish. Then "Write the plan". Send without the promise first: it is refused.
4. Customer: Training, open the plan, "Say yes to this plan", tick, pay.
5. Customer: "Book a lesson". The price is "Paid with your plan".
6. Partner: accept and finish the lesson. Customer: one lesson less.
7. Partner: Training plans, open it. Change skills, add homework, tick "The owner was there". Customer: see it, tick the homework.
8. Partner: accept a lesson, and after its start "Nobody came". The first time no lesson is lost, the second time one is.
9. Finish all lessons, write the summary. Customer: "Ask for a new plan". Partner: "Write a new plan", without an assessment.
10. Customer: on a confirmed booking "Report a problem", Cruel treatment. The trainer is gone from the search. Admin: Training, "Look at it", "End the pause".
11. Set the pet to aggressive: only trainers with experience show.
12. Customer: cancel a plan with lessons left. The money for unused lessons is in the wallet.

## Food and accessories

Partner app, with a partner who does "Pet food & accessories":
1. Open Shop, Products, Delivery. Write ₹50, free from ₹1000, 3 days. Save.
2. Add a product, search the list, choose one, write a price for a size, then add a batch with its date and stock.
3. Add a product, "Suggest a new product". Send it empty: the problems show at the fields. Try a collar without a size guide or neck: it is refused. Fill it in and send it. It says that our team checks it.

Customer app, Pet Care, "Food and accessories":
4. Write "Chicken" as an allergy of the pet. Open food with chicken: the warning is red, and "Add to basket" asks first.
5. Open a collar. Without a neck size the page asks for it and opens the pet. Change the pet, write the neck in cm, save, and open the shop again: the size is suggested with the reason. Size and colour are chosen separately.
6. Open a prescription diet: it cannot be added before the photo of the vet's note, the vet and the last valid day were sent.
7. Add a product of one seller, then one of another seller: the app asks before it starts a new basket.
8. In the basket ask for more than there is: the page offers what is left or another seller with the price, and changes nothing by itself.
9. Add the address, order and pay online. Close the payment and open the order again: it can still be paid until the time shown.
10. "Buy again" fills the basket. "Cancel this order" says first what comes back.

Partner app again:
11. Orders, New: open the order. Before packing only the town shows. Look at the vet's note and tick it, tick the check, pack. Then the address and phone show. "Give it to the carrier" with a tracking number, then "It was delivered".

Customer app again:
12. Follow the order and see the tracking number. After the delivery ask for a return or, for a wrong size, an exchange. "Arrived damaged" needs a photo. The page says who pays for the delivery.
13. Partner: Returns, agree or refuse with a reason. Then "It is back with me"; an exchange asks for the new carrier.
14. Customer: rate the order with stars and the fit. Partner: "Why things come back" shows the reason and the fit.
15. Send another order and tap "It came back undelivered" as the partner: the customer gets everything back, and food does not return to the stock.
16. Customer: "My pet got ill, or it broke". For "ill" the app shows the vets afterwards. Stop the batch in the admin panel: the order shows "Do not use this product", and the partner sees the batch as stopped.

## Pet transport

1. Admin: Pet Care settings, transport: set a base price and a price per km.
2. Partner app: a partner with the work transport and an approved paper "vehicle": Work, Pet transport, Vehicles, add one.
3. Admin: Transport, Vehicles: approve it.
4. Customer app: Pet Care, Pet transport, "Ask for a trip". Choose a crate that is smaller than the pet needs: it is not offered.
5. Partner: the trip rings. No address shows yet. "Take this trip".
6. Customer: pay, and read the code. Partner: "Check the crate and take the pet". Leave one check out: it is refused.
7. Partner: "Start the trip" and confirm the rule. Customer: see the map.
8. Partner: "We had a water break", then "I am at the drop", then hand over with the code that the customer sees.
9. Ask again. At the drop wait for the agreed time: "Bring back" shows. The customer has a new code and the higher price.
10. Ask again. "Report a problem", "Vehicle or AC failed". "Find another vehicle", or Admin: Transport, "Give to another partner". The second partner takes the pet over with the code of the first.
11. The driver can "Ask someone else" while the first one has not answered. With a second vehicle of their own that is free, the driver swaps at once, without a code.
12. Admin: end a trip without the code. A note is needed.

## Photo sessions

1. Vendor app, a partner with the work Photography: Photo sessions, Opening hours. Set "My place" and "Home visits" (needs "how far you go" in the details).
2. Packages: add one for the studio and one outdoors. Portfolio: add a photo.
3. Customer app: Pet Care, Photo session. Choose place and style, open the photographer, "Choose a time", send.
4. Vendor: Accept. Customer: pay the advance. The code shows.
5. Vendor, on the day: "is here", type the code. Start and end a break. "The pictures are taken".
6. Vendor: add previews, at least as many as in the package, and send them.
7. Customer: "Choose your photos". Take one more than the package: the extra price shows. Send, pay the rest.
8. Vendor: add the edited photo for each one, deliver. Customer: "Open the photos". Only the chosen ones are there.
9. Marketing: the switch is off, so the vendor has no "Show as past work". Switch it on, add one, switch it off: it is gone from the portfolio.
10. Outdoors: "New date for bad weather" on both sides, three times in total.
11. During a session: "does not take part". Offer a second try, answer in the customer app. Then offer money back.
12. A session whose photos are late: Admin shows the alert and puts it on top of Photo Sessions. Cancelling gives everything back.

## Adoption

1. Partner with the work "Animal shelter" and an approved paper: Adoption, Animals, "Add an animal". Try "Green parrot" as the breed: it is refused.
2. Write "only 5k" in the story and send. Customer: the animal is not there.
3. Admin: Adoption, To review: the price is marked. Refuse with a reason. Partner: correct it and send. Admin: approve. Customer: now it is there.
4. Partner: change the story. Customer still sees the old one. Admin sees both side by side.
5. Customer: apply. A birth date under 18 is refused. Apply with a second customer too.
6. Partner: "I look at it" (the phone shows now), ask a question, plan a meeting (the address shows now).
7. Customer: answer, ask for another time. Partner: change the meeting. Customer: "Yes, that works".
8. Partner: approve one. Approving the second one is refused.
9. Customer: read and sign, see the code. Partner: hand over with the code.
10. The second customer has a kind message. The first one opens the profile of the new pet with its vaccinations.
11. Follow-ups come 1 and 3 months after the handover: send photos, answer them.
12. Customer: "It does not work out". Partner: set the day, then "is back". The profile is gone, and the listing is a draft.
13. Three customers report one animal: it is hidden. Admin: Reports, "All is well".

## Insurance

1. Partner with the work "insurance" and a valid licence: Insurance, "Your page", fill it in, send.
2. Customer: Pet insurance, "See insurance companies". The company is not there yet.
3. Admin: Insurance, "Read", approve. Now the customer sees it.
4. Customer: open it, "Ask them to contact me", read the details. The button works only after "I agree". Send.
5. Partner: the lead is new. "I have received it", "I contacted the owner".
6. Customer: the request shows it. "Withdraw my consent".
7. Partner: the lead has only its number and must be deleted. Confirm it.
8. Admin: Contacts shows the withdrawal and the deletion, and no name or phone of the owner.
9. Partner: change the text. The customer still sees the old one until the admin approves.
10. Partner: switch off "takes new work". The customer sees only the contact.

## Farm animals

1. Vendor app, livestock vet: Farm visits, Services and prices, add a health visit with 300 a visit, 20 an animal, 10 a km after 2 km.
2. Customer app: Pet Care, Farm animals, Ask for a visit. Answer "Yes" to several ill animals: the helpline shows with a call button.
3. Mark it urgent, see the prices, choose the vet and ask. The vendor phone rings.
4. Vendor: accept with a time. Only now the phone number and address show. Customer: pay.
5. Turn the network of the vendor phone off, with the app open. Tap "I am at the farm", add a treatment with 7 days for milk, finish. Each one shows under "Waiting to be sent".
6. Turn the network on and tap "Send now". Tap it again: there is still one treatment.
7. Customer: the red box shows "No milk for sale until" with the date. Tap "Ask for the next visit": vet and herd are filled in.
8. Set the registration of the vet to yesterday during a visit: a treatment is refused.
9. Leave an urgent request alone for 20 minutes: it ends, and the owner sees "Ask another vet" with the same form.
10. Admin: Pet Care, Farm visits. Open the medical words with a reason, mark the outbreak as handled, cancel a visit. A visit that began and is over by now can be ended with "End this visit".

## Messages to the customer

Needs a phone with the Customer app, built with its `google-services.json`, and the Firebase service account in the developer panel. Without them nothing is sent, and everything else works.

1. Customer: sign in, allow notifications, book a vet, then close the app.
2. Partner: accept. The phone shows "Your booking is confirmed" with the time.
3. Partner: check in, start, add an extra, finish. Each new message takes the place of the one before.
4. Customer: cancel a booking yourself. No message comes.
5. Partner: cancel a booking that was paid online. The message says that the refund is in the balance.
6. Leave a request alone until its time is over: "Your booking is not possible".
7. Boarding: send two updates on one day. Only the first one gives a message. Then report an emergency: "Please open the app now".
8. Food and accessories: pack, send and deliver an order. Then stop its batch as an admin: the buyer is warned.
9. Read each message on the locked phone: no name, address, code, amount or word about health.
