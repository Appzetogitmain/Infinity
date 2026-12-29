-- CreateTable
CREATE TABLE "laundry_shops" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "about" TEXT NOT NULL DEFAULT '',
    "owner_name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "address_line" TEXT NOT NULL,
    "area" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "pincode" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "open_time" TEXT NOT NULL DEFAULT '09:00',
    "close_time" TEXT NOT NULL DEFAULT '20:00',
    "days_off" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "radius_km" INTEGER NOT NULL DEFAULT 8,
    "pickup_by" TEXT NOT NULL DEFAULT 'infinity',
    "return_by" TEXT NOT NULL DEFAULT 'infinity',
    "takes_self_drop" BOOLEAN NOT NULL DEFAULT true,
    "takes_cash" BOOLEAN NOT NULL DEFAULT true,
    "is_eco" BOOLEAN NOT NULL DEFAULT false,
    "pickup_paise" INTEGER NOT NULL DEFAULT 3000,
    "return_paise" INTEGER NOT NULL DEFAULT 3000,
    "free_from_paise" INTEGER NOT NULL DEFAULT 0,
    "minimum_paise" INTEGER NOT NULL DEFAULT 0,
    "orders_per_window" INTEGER NOT NULL DEFAULT 6,
    "grams_per_day" INTEGER NOT NULL DEFAULT 0,
    "guess_grams" INTEGER NOT NULL DEFAULT 5000,
    "express_bps" INTEGER NOT NULL DEFAULT 0,
    "express_hours" INTEGER NOT NULL DEFAULT 0,
    "preferences" JSONB NOT NULL DEFAULT '{}',
    "damage_policy" TEXT NOT NULL DEFAULT '',
    "rating_sum" INTEGER NOT NULL DEFAULT 0,
    "rating_count" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "approval_status" TEXT NOT NULL DEFAULT 'draft',
    "rejection_reason" TEXT NOT NULL DEFAULT '',
    "requested_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "laundry_shops_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_services" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "service" TEXT NOT NULL,
    "is_on" BOOLEAN NOT NULL DEFAULT true,
    "approval_status" TEXT NOT NULL DEFAULT 'pending',
    "rejection_reason" TEXT NOT NULL DEFAULT '',
    "places" TEXT[] DEFAULT ARRAY['shop']::TEXT[],
    "hours" INTEGER NOT NULL DEFAULT 48,
    "commission_bps" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "laundry_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_rates" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "service" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "group" TEXT NOT NULL DEFAULT 'any',
    "unit" TEXT NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "express_paise" INTEGER NOT NULL DEFAULT 0,
    "minimum" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "laundry_rates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_closures" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "laundry_closures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_staff" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "phone" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'invited',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "laundry_staff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_orders" (
    "order_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "shop_id" UUID NOT NULL,
    "origin" TEXT NOT NULL DEFAULT 'app',
    "kind" TEXT NOT NULL DEFAULT 'collect',
    "pickup_by" TEXT NOT NULL,
    "return_by" TEXT NOT NULL,
    "guest_name" TEXT NOT NULL DEFAULT '',
    "guest_phone" TEXT NOT NULL DEFAULT '',
    "pickup_address" JSONB,
    "return_address" JSONB,
    "start_at" TIMESTAMPTZ(3) NOT NULL,
    "due_at" TIMESTAMPTZ(3) NOT NULL,
    "first_due_at" TIMESTAMPTZ(3) NOT NULL,
    "is_express" BOOLEAN NOT NULL DEFAULT false,
    "express_bps" INTEGER NOT NULL DEFAULT 0,
    "is_firm" BOOLEAN NOT NULL DEFAULT true,
    "bags" INTEGER NOT NULL DEFAULT 1,
    "grams" INTEGER NOT NULL DEFAULT 0,
    "preferences" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "preference_paise" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT NOT NULL DEFAULT '',
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "spend_limit_paise" INTEGER NOT NULL DEFAULT 0,
    "spent_paise" INTEGER NOT NULL DEFAULT 0,
    "service_paise" INTEGER NOT NULL,
    "pickup_paise" INTEGER NOT NULL DEFAULT 0,
    "return_paise" INTEGER NOT NULL DEFAULT 0,
    "platform_paise" INTEGER NOT NULL DEFAULT 0,
    "discount_paise" INTEGER NOT NULL DEFAULT 0,
    "covered_paise" INTEGER NOT NULL DEFAULT 0,
    "estimate_paise" INTEGER NOT NULL,
    "pay_by" TEXT NOT NULL DEFAULT 'online',
    "paid_paise" INTEGER NOT NULL DEFAULT 0,
    "offline_paise" INTEGER NOT NULL DEFAULT 0,
    "refund_paise" INTEGER NOT NULL DEFAULT 0,
    "commission_bps" INTEGER NOT NULL DEFAULT 0,
    "trip_fee_paise" INTEGER NOT NULL DEFAULT 0,
    "start_code" TEXT NOT NULL DEFAULT '',
    "subscription_id" UUID,
    "rewash_of_id" UUID,
    "found" JSONB NOT NULL DEFAULT '[]',
    "assigned_staff_id" UUID,
    "has_split_consent" BOOLEAN NOT NULL DEFAULT false,
    "reminded_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "laundry_orders_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "laundry_items" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "rate_id" UUID,
    "service" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "express_paise" INTEGER NOT NULL DEFAULT 0,
    "minimum" INTEGER NOT NULL DEFAULT 0,
    "declared" INTEGER NOT NULL,
    "accepted" INTEGER,
    "received" INTEGER NOT NULL DEFAULT 0,
    "packed" INTEGER NOT NULL DEFAULT 0,
    "returned" INTEGER NOT NULL DEFAULT 0,
    "missing" INTEGER NOT NULL DEFAULT 0,
    "line_paise" INTEGER NOT NULL,
    "covered_by" INTEGER NOT NULL DEFAULT 0,
    "tag" TEXT NOT NULL DEFAULT '',
    "color" TEXT NOT NULL DEFAULT '',
    "material" TEXT NOT NULL DEFAULT '',
    "condition" TEXT NOT NULL DEFAULT '',
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "components" JSONB NOT NULL DEFAULT '[]',
    "is_accepted" BOOLEAN NOT NULL DEFAULT true,
    "refusal" TEXT NOT NULL DEFAULT '',
    "stage" TEXT NOT NULL DEFAULT 'waiting',
    "is_checked" BOOLEAN NOT NULL DEFAULT false,
    "is_rework" BOOLEAN NOT NULL DEFAULT false,
    "staff_id" UUID,
    "bag_id" UUID,
    "due_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "laundry_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_bags" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'in',
    "holder" TEXT NOT NULL DEFAULT 'customer',
    "holder_id" UUID,
    "rack" TEXT NOT NULL DEFAULT '',
    "is_missing" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "laundry_bags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_weighings" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "gross_grams" INTEGER NOT NULL,
    "tare_grams" INTEGER NOT NULL,
    "photo" TEXT NOT NULL DEFAULT '',
    "by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "laundry_weighings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_quotes" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "lines" JSONB NOT NULL,
    "bill" JSONB NOT NULL,
    "old_paise" INTEGER NOT NULL,
    "total_paise" INTEGER NOT NULL,
    "due_at" TIMESTAMPTZ(3) NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '',
    "risk" TEXT NOT NULL DEFAULT '',
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" TEXT NOT NULL DEFAULT 'sent',
    "made_by" UUID NOT NULL,
    "answered_by" UUID,
    "answer" TEXT NOT NULL DEFAULT '',
    "answered_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "laundry_quotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_tasks" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "leg" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "by" TEXT NOT NULL,
    "driver_id" UUID,
    "staff_id" UUID,
    "status" TEXT NOT NULL DEFAULT 'open',
    "code" TEXT NOT NULL,
    "wrong_codes" INTEGER NOT NULL DEFAULT 0,
    "bag_codes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "window_at" TIMESTAMPTZ(3) NOT NULL,
    "pay_paise" INTEGER NOT NULL DEFAULT 0,
    "distance_km" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cash_paise" INTEGER NOT NULL DEFAULT 0,
    "fail_reason" TEXT NOT NULL DEFAULT '',
    "proof" TEXT NOT NULL DEFAULT '',
    "assigned_at" TIMESTAMPTZ(3),
    "arrived_at" TIMESTAMPTZ(3),
    "done_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "laundry_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_handovers" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "task_id" UUID,
    "from_holder" TEXT NOT NULL,
    "from_id" UUID,
    "to_holder" TEXT NOT NULL,
    "to_id" UUID,
    "bag_codes" TEXT[],
    "proof" TEXT NOT NULL,
    "photo" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "operation" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "laundry_handovers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_work_logs" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "from_stage" TEXT NOT NULL,
    "to_stage" TEXT NOT NULL,
    "is_rework" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT NOT NULL DEFAULT '',
    "photo" TEXT NOT NULL DEFAULT '',
    "by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "laundry_work_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_plans" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "about" TEXT NOT NULL DEFAULT '',
    "price_paise" INTEGER NOT NULL,
    "days" INTEGER NOT NULL DEFAULT 30,
    "grams" INTEGER NOT NULL DEFAULT 0,
    "pieces" INTEGER NOT NULL DEFAULT 0,
    "pickups" INTEGER NOT NULL DEFAULT 0,
    "extra_kg_paise" INTEGER NOT NULL DEFAULT 0,
    "max_pause_days" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "laundry_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_subscriptions" (
    "order_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "grams" INTEGER NOT NULL,
    "pieces" INTEGER NOT NULL,
    "pickups" INTEGER NOT NULL,
    "extra_kg_paise" INTEGER NOT NULL,
    "start_day" DATE NOT NULL,
    "end_day" DATE NOT NULL,
    "max_pause_days" INTEGER NOT NULL DEFAULT 0,
    "paused_from" DATE,
    "paused_days" INTEGER NOT NULL DEFAULT 0,
    "is_paid" BOOLEAN NOT NULL DEFAULT false,
    "refund_paise" INTEGER NOT NULL DEFAULT 0,
    "commission_bps" INTEGER NOT NULL DEFAULT 0,
    "offline_method" TEXT NOT NULL DEFAULT '',
    "is_renewal" BOOLEAN NOT NULL DEFAULT false,
    "weekdays" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "hour" INTEGER NOT NULL DEFAULT 10,
    "address" JSONB,
    "skipped" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "laundry_subscriptions_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "laundry_plan_uses" (
    "id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "grams" INTEGER NOT NULL DEFAULT 0,
    "pieces" INTEGER NOT NULL DEFAULT 0,
    "pickups" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'held',
    "day" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "laundry_plan_uses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_coupons" (
    "id" UUID NOT NULL,
    "shop_id" UUID,
    "code" TEXT NOT NULL,
    "percent_bps" INTEGER NOT NULL DEFAULT 0,
    "amount_paise" INTEGER NOT NULL DEFAULT 0,
    "minimum_paise" INTEGER NOT NULL DEFAULT 0,
    "from_day" DATE NOT NULL,
    "to_day" DATE NOT NULL,
    "max_uses" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "laundry_coupons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_coupon_uses" (
    "order_id" UUID NOT NULL,
    "coupon_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "is_ours" BOOLEAN NOT NULL,
    "paise" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "laundry_coupon_uses_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "laundry_appointments" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "place" TEXT NOT NULL DEFAULT 'shop',
    "start_at" TIMESTAMPTZ(3) NOT NULL,
    "staff_id" UUID,
    "status" TEXT NOT NULL DEFAULT 'planned',
    "notes" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "laundry_appointments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_measurements" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'in',
    "values" JSONB NOT NULL,
    "shared_with" UUID[] DEFAULT ARRAY[]::UUID[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "laundry_measurements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_claims" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "order_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "problem" TEXT NOT NULL,
    "item_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "details" TEXT NOT NULL,
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "snapshot" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "shop_answer" TEXT NOT NULL DEFAULT '',
    "decision" TEXT NOT NULL DEFAULT '',
    "decision_note" TEXT NOT NULL DEFAULT '',
    "refund_paise" INTEGER NOT NULL DEFAULT 0,
    "paid_by" TEXT NOT NULL DEFAULT 'shop',
    "owner_id" UUID,
    "next_update_at" TIMESTAMPTZ(3) NOT NULL,
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "review_of_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "laundry_claims_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_receipts" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "method" TEXT NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "taken_by" UUID NOT NULL,
    "operation" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "laundry_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_payouts" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "reference" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "paid_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "laundry_payouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_reviews" (
    "order_id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "stars" INTEGER NOT NULL,
    "text" TEXT NOT NULL DEFAULT '',
    "reply" TEXT NOT NULL DEFAULT '',
    "is_hidden" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "laundry_reviews_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "laundry_favourites" (
    "customer_id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "laundry_favourites_pkey" PRIMARY KEY ("customer_id","shop_id")
);

-- CreateTable
CREATE TABLE "laundry_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "laundry_settings_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "laundry_shops_owner_id_idx" ON "laundry_shops"("owner_id");

-- CreateIndex
CREATE INDEX "laundry_shops_is_active_idx" ON "laundry_shops"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "laundry_services_shop_id_service_key" ON "laundry_services"("shop_id", "service");

-- CreateIndex
CREATE INDEX "laundry_rates_shop_id_service_idx" ON "laundry_rates"("shop_id", "service");

-- CreateIndex
CREATE UNIQUE INDEX "laundry_closures_shop_id_day_key" ON "laundry_closures"("shop_id", "day");

-- CreateIndex
CREATE INDEX "laundry_staff_phone_idx" ON "laundry_staff"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "laundry_staff_shop_id_phone_key" ON "laundry_staff"("shop_id", "phone");

-- CreateIndex
CREATE UNIQUE INDEX "laundry_orders_number_key" ON "laundry_orders"("number");

-- CreateIndex
CREATE INDEX "laundry_orders_shop_id_start_at_idx" ON "laundry_orders"("shop_id", "start_at");

-- CreateIndex
CREATE INDEX "laundry_orders_shop_id_due_at_idx" ON "laundry_orders"("shop_id", "due_at");

-- CreateIndex
CREATE INDEX "laundry_orders_subscription_id_idx" ON "laundry_orders"("subscription_id");

-- CreateIndex
CREATE INDEX "laundry_items_order_id_idx" ON "laundry_items"("order_id");

-- CreateIndex
CREATE INDEX "laundry_items_bag_id_idx" ON "laundry_items"("bag_id");

-- CreateIndex
CREATE UNIQUE INDEX "laundry_bags_order_id_code_key" ON "laundry_bags"("order_id", "code");

-- CreateIndex
CREATE INDEX "laundry_weighings_order_id_idx" ON "laundry_weighings"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "laundry_quotes_order_id_version_key" ON "laundry_quotes"("order_id", "version");

-- CreateIndex
CREATE INDEX "laundry_tasks_driver_id_status_idx" ON "laundry_tasks"("driver_id", "status");

-- CreateIndex
CREATE INDEX "laundry_tasks_status_window_at_idx" ON "laundry_tasks"("status", "window_at");

-- CreateIndex
CREATE UNIQUE INDEX "laundry_tasks_order_id_leg_attempt_key" ON "laundry_tasks"("order_id", "leg", "attempt");

-- CreateIndex
CREATE UNIQUE INDEX "laundry_handovers_operation_key" ON "laundry_handovers"("operation");

-- CreateIndex
CREATE INDEX "laundry_handovers_order_id_created_at_idx" ON "laundry_handovers"("order_id", "created_at");

-- CreateIndex
CREATE INDEX "laundry_work_logs_order_id_created_at_idx" ON "laundry_work_logs"("order_id", "created_at");

-- CreateIndex
CREATE INDEX "laundry_plans_shop_id_idx" ON "laundry_plans"("shop_id");

-- CreateIndex
CREATE INDEX "laundry_subscriptions_customer_id_idx" ON "laundry_subscriptions"("customer_id");

-- CreateIndex
CREATE INDEX "laundry_subscriptions_shop_id_idx" ON "laundry_subscriptions"("shop_id");

-- CreateIndex
CREATE INDEX "laundry_plan_uses_order_id_idx" ON "laundry_plan_uses"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "laundry_plan_uses_subscription_id_order_id_key" ON "laundry_plan_uses"("subscription_id", "order_id");

-- CreateIndex
CREATE UNIQUE INDEX "laundry_plan_uses_subscription_id_day_key" ON "laundry_plan_uses"("subscription_id", "day");

-- CreateIndex
CREATE UNIQUE INDEX "laundry_coupons_code_key" ON "laundry_coupons"("code");

-- CreateIndex
CREATE INDEX "laundry_coupons_shop_id_idx" ON "laundry_coupons"("shop_id");

-- CreateIndex
CREATE INDEX "laundry_coupon_uses_coupon_id_idx" ON "laundry_coupon_uses"("coupon_id");

-- CreateIndex
CREATE INDEX "laundry_appointments_order_id_idx" ON "laundry_appointments"("order_id");

-- CreateIndex
CREATE INDEX "laundry_appointments_start_at_idx" ON "laundry_appointments"("start_at");

-- CreateIndex
CREATE INDEX "laundry_measurements_customer_id_idx" ON "laundry_measurements"("customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "laundry_claims_number_key" ON "laundry_claims"("number");

-- CreateIndex
CREATE UNIQUE INDEX "laundry_claims_review_of_id_key" ON "laundry_claims"("review_of_id");

-- CreateIndex
CREATE INDEX "laundry_claims_order_id_idx" ON "laundry_claims"("order_id");

-- CreateIndex
CREATE INDEX "laundry_claims_status_next_update_at_idx" ON "laundry_claims"("status", "next_update_at");

-- CreateIndex
CREATE UNIQUE INDEX "laundry_receipts_operation_key" ON "laundry_receipts"("operation");

-- CreateIndex
CREATE INDEX "laundry_receipts_shop_id_created_at_idx" ON "laundry_receipts"("shop_id", "created_at");

-- CreateIndex
CREATE INDEX "laundry_receipts_order_id_idx" ON "laundry_receipts"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "laundry_payouts_shop_id_reference_key" ON "laundry_payouts"("shop_id", "reference");

-- CreateIndex
CREATE INDEX "laundry_reviews_shop_id_created_at_idx" ON "laundry_reviews"("shop_id", "created_at");

-- AddForeignKey
ALTER TABLE "laundry_services" ADD CONSTRAINT "laundry_services_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "laundry_shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_rates" ADD CONSTRAINT "laundry_rates_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "laundry_shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_closures" ADD CONSTRAINT "laundry_closures_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "laundry_shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_staff" ADD CONSTRAINT "laundry_staff_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "laundry_shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_orders" ADD CONSTRAINT "laundry_orders_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_orders" ADD CONSTRAINT "laundry_orders_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "laundry_shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_orders" ADD CONSTRAINT "laundry_orders_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "laundry_subscriptions"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_orders" ADD CONSTRAINT "laundry_orders_rewash_of_id_fkey" FOREIGN KEY ("rewash_of_id") REFERENCES "laundry_orders"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_items" ADD CONSTRAINT "laundry_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "laundry_orders"("order_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_items" ADD CONSTRAINT "laundry_items_rate_id_fkey" FOREIGN KEY ("rate_id") REFERENCES "laundry_rates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_items" ADD CONSTRAINT "laundry_items_bag_id_fkey" FOREIGN KEY ("bag_id") REFERENCES "laundry_bags"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_bags" ADD CONSTRAINT "laundry_bags_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "laundry_orders"("order_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_weighings" ADD CONSTRAINT "laundry_weighings_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "laundry_orders"("order_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_quotes" ADD CONSTRAINT "laundry_quotes_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "laundry_orders"("order_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_tasks" ADD CONSTRAINT "laundry_tasks_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "laundry_orders"("order_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_handovers" ADD CONSTRAINT "laundry_handovers_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "laundry_orders"("order_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_work_logs" ADD CONSTRAINT "laundry_work_logs_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "laundry_orders"("order_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_work_logs" ADD CONSTRAINT "laundry_work_logs_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "laundry_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_plans" ADD CONSTRAINT "laundry_plans_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "laundry_shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_subscriptions" ADD CONSTRAINT "laundry_subscriptions_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_subscriptions" ADD CONSTRAINT "laundry_subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "laundry_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_subscriptions" ADD CONSTRAINT "laundry_subscriptions_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "laundry_shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_plan_uses" ADD CONSTRAINT "laundry_plan_uses_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "laundry_subscriptions"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_plan_uses" ADD CONSTRAINT "laundry_plan_uses_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "laundry_orders"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_coupons" ADD CONSTRAINT "laundry_coupons_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "laundry_shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_coupon_uses" ADD CONSTRAINT "laundry_coupon_uses_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "laundry_orders"("order_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_coupon_uses" ADD CONSTRAINT "laundry_coupon_uses_coupon_id_fkey" FOREIGN KEY ("coupon_id") REFERENCES "laundry_coupons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_appointments" ADD CONSTRAINT "laundry_appointments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "laundry_orders"("order_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_claims" ADD CONSTRAINT "laundry_claims_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "laundry_orders"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_claims" ADD CONSTRAINT "laundry_claims_review_of_id_fkey" FOREIGN KEY ("review_of_id") REFERENCES "laundry_claims"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_receipts" ADD CONSTRAINT "laundry_receipts_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "laundry_orders"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_receipts" ADD CONSTRAINT "laundry_receipts_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "laundry_shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_payouts" ADD CONSTRAINT "laundry_payouts_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "laundry_shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_reviews" ADD CONSTRAINT "laundry_reviews_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "laundry_orders"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_reviews" ADD CONSTRAINT "laundry_reviews_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "laundry_shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_favourites" ADD CONSTRAINT "laundry_favourites_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "laundry_shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

