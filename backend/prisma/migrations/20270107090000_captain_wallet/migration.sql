-- One wallet for each captain: the deliveries done and the cash recorded before now move into wallet_entries.
-- It only adds rows. Every reference is unique, so nothing is booked twice.

-- A delivery: the captain's pay, less the cash they took from the customer.
INSERT INTO "wallet_entries" ("id", "account_id", "amount_paise", "kind", "reference", "created_at")
SELECT gen_random_uuid(), done."driver_id", (done."pay" - done."cash")::int,
  CASE WHEN done."cash" > 0 THEN 'delivery.cash' ELSE 'delivery.pay' END, 'delivery:' || done."order_id", done."at"
FROM (
  SELECT f."order_id", f."driver_id", f."rider_pay_paise"::bigint AS "pay",
    CASE WHEN f."payment_method" = 'cash' THEN o."total_paise" ELSE 0 END AS "cash", COALESCE(f."delivered_at", f."created_at") AS "at"
  FROM "food_orders" f JOIN "orders" o ON o."id" = f."order_id"
  WHERE o."status" = 'delivered' AND f."driver_id" IS NOT NULL
  UNION ALL
  SELECT g."order_id", g."driver_id", g."rider_pay_paise"::bigint,
    CASE WHEN g."payment_method" = 'cash' THEN o."total_paise" ELSE 0 END, o."updated_at"
  FROM "grocery_orders" g JOIN "orders" o ON o."id" = g."order_id"
  WHERE o."status" = 'delivered' AND g."driver_id" IS NOT NULL
  UNION ALL
  SELECT b."order_id", b."driver_id", b."rider_pay_paise"::bigint, b."collected_paise"::bigint, COALESCE(b."completed_at", b."created_at")
  FROM "beauty_sales" b JOIN "orders" o ON o."id" = b."order_id"
  WHERE o."status" = 'completed' AND b."driver_id" IS NOT NULL
) AS done
WHERE done."pay" <> done."cash"
ON CONFLICT ("reference") DO NOTHING;

-- Cash handed in and pay sent, as recorded on the old Food delivery page. A row taken back holds its amount below zero.
INSERT INTO "wallet_entries" ("id", "account_id", "amount_paise", "kind", "reference", "note", "created_at")
SELECT gen_random_uuid(), p."party_id", CASE WHEN p."direction" = 'collect' THEN p."amount_paise" ELSE -p."amount_paise" END,
  CASE WHEN p."direction" = 'collect' THEN 'cash.received' ELSE 'payout' END, 'food-payout:' || p."id", p."note", p."created_at"
FROM "food_payouts" p JOIN "accounts" a ON a."id" = p."party_id"
WHERE p."party" = 'driver' AND p."amount_paise" <> 0
ON CONFLICT ("reference") DO NOTHING;
