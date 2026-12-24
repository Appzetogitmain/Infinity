# 0004: Online payments, balances and withdrawals

Date: 2026-12-24. Status: proposed, needs the head's approval.

**Payments (`core/payments`)**

- Razorpay takes online payments for every module. A module calls `registerPayable` and says what is due and what happens after paying. It never talks to Razorpay itself.
- The keys come from the developer panel. Without them the server answers that online payment is not available, and cash still works.
- The server checks the signature of each payment. The app and Razorpay's webhook both report it, and only the first report counts, so a payment is also booked when the app was closed.

**Balance**

- Customers and drivers have a balance. It is the sum of the rows in `wallet_entries`; no total is stored. Every row has a reference that can be used only once, so a repeated request books nothing twice.
- Refunds go to the balance, not back to the card or bank. Money that arrives twice or too late also goes there.
- After a cash trip the driver owes our share, so the balance of a driver can be below zero. A driver pays it by adding money, or an admin books the cash.

**Withdrawals**

- Only drivers can ask for money, from Rs 100. An admin sends it by hand and marks it as paid. Nothing is sent automatically.
- UPI and bank details are encrypted with `ENCRYPTION_KEY`. Each time an admin opens the list, it is written to the audit log.

**Open**

- Not tested with real Razorpay keys yet.
- Refunds to the card or bank, if the client wants them.
