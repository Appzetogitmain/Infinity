# 0004: Online payments, balances and withdrawals

Date: 2026-12-24. Status: proposed, needs the head's approval.

**Payments (`core/payments`)**

- Razorpay takes online payments for every module. A module calls `registerPayable` and says what is due and what happens after paying. It never talks to Razorpay itself.
- The keys come from the developer panel. Without them the server answers that online payment is not available, and cash still works.
- The server checks the signature of each payment. The app and Razorpay's webhook both report it, and only the first report counts, so a payment is also booked when the app was closed.

**Balance**

- Customers and drivers have a balance. It is the sum of the rows in `wallet_entries`; no total is stored. Every row has a reference that can be used only once, so a repeated request books nothing twice.
- Refunds go to the balance, not back to the card or bank. Money that arrives twice or too late also goes there.
- A captain has this one balance for every job. A cash ride takes our share off it. A delivery of Food, Grocery or Beauty adds their pay and takes off the cash they took. Above zero we owe them; below zero they hold our cash.
- Above the cash limit, which an admin sets in Global > Captain Wallet, a captain gets no new rides or deliveries (decided by Shubham on 29 December 2026). They hand the cash in, or pay it with Add money.
- The migration `20270107090000_captain_wallet` moves past deliveries and the old Food captain payouts into the balance.

**Withdrawals**

- Only drivers can ask for money. An admin sets the smallest amount (Rs 100 until then), sends it by hand and marks it as paid. Nothing is sent automatically.
- UPI and bank details are encrypted with `ENCRYPTION_KEY`. Each time an admin opens the list, it is written to the audit log.

**Open**

- Not tested with real Razorpay keys yet.
- Refunds to the card or bank, if the client wants them.
