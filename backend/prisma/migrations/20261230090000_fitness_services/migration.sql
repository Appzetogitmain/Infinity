-- Fitness & Sports (M07), release 3: the 16 services, packages, batches, staff, offline sales, coupons and progress. Adds tables only.
-- CreateTable
CREATE TABLE "fitness_services" (
    "venue_id" UUID NOT NULL,
    "service" TEXT NOT NULL,
    "is_on" BOOLEAN NOT NULL DEFAULT true,
    "approval_status" TEXT NOT NULL DEFAULT 'pending',
    "rejection_reason" TEXT NOT NULL DEFAULT '',
    "commission_bps" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fitness_services_pkey" PRIMARY KEY ("venue_id","service")
);

-- CreateTable
CREATE TABLE "fitness_setups" (
    "venue_id" UUID NOT NULL,
    "workplace" TEXT NOT NULL DEFAULT 'venue',
    "travel_km" INTEGER NOT NULL DEFAULT 0,
    "travel_fee_paise" INTEGER NOT NULL DEFAULT 0,
    "cards" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "renewal_bps" INTEGER,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fitness_setups_pkey" PRIMARY KEY ("venue_id")
);

-- CreateTable
CREATE TABLE "fitness_plan_rules" (
    "plan_id" UUID NOT NULL,
    "rules" JSONB NOT NULL,

    CONSTRAINT "fitness_plan_rules_pkey" PRIMARY KEY ("plan_id")
);

-- CreateTable
CREATE TABLE "fitness_membership_rules" (
    "membership_id" UUID NOT NULL,
    "rules" JSONB NOT NULL,

    CONSTRAINT "fitness_membership_rules_pkey" PRIMARY KEY ("membership_id")
);

-- CreateTable
CREATE TABLE "fitness_offers" (
    "id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "service" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "about" TEXT NOT NULL DEFAULT '',
    "sessions" INTEGER NOT NULL DEFAULT 1,
    "valid_days" INTEGER NOT NULL DEFAULT 30,
    "price_paise" INTEGER NOT NULL,
    "is_trial" BOOLEAN NOT NULL DEFAULT false,
    "needs_acceptance" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fitness_offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fitness_packages" (
    "order_id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "offer_id" UUID,
    "batch_id" UUID,
    "customer_name" TEXT NOT NULL,
    "customer_phone" TEXT NOT NULL,
    "service" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sessions" INTEGER NOT NULL,
    "used" INTEGER NOT NULL DEFAULT 0,
    "start_day" DATE NOT NULL,
    "end_day" DATE NOT NULL,
    "commission_bps" INTEGER NOT NULL,
    "payment_status" TEXT NOT NULL DEFAULT 'due',
    "pay_by" TIMESTAMPTZ(3) NOT NULL,
    "refund_paise" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fitness_packages_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "fitness_batches" (
    "id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "about" TEXT NOT NULL DEFAULT '',
    "price_paise" INTEGER NOT NULL,
    "capacity" INTEGER NOT NULL,
    "held" INTEGER NOT NULL DEFAULT 0,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fitness_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fitness_batch_sessions" (
    "session_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,

    CONSTRAINT "fitness_batch_sessions_pkey" PRIMARY KEY ("session_id")
);

-- CreateTable
CREATE TABLE "fitness_batch_attendance" (
    "session_id" UUID NOT NULL,
    "package_id" UUID NOT NULL,
    "is_present" BOOLEAN NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fitness_batch_attendance_pkey" PRIMARY KEY ("session_id","package_id")
);

-- CreateTable
CREATE TABLE "fitness_booking_extras" (
    "booking_id" UUID NOT NULL,
    "package_id" UUID,
    "goal" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "travel_fee_paise" INTEGER NOT NULL DEFAULT 0,
    "journey_at" TIMESTAMPTZ(3),
    "arrived_at" TIMESTAMPTZ(3),
    "trainer_note" TEXT NOT NULL DEFAULT '',
    "answer" TEXT NOT NULL DEFAULT '',
    "problem" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "fitness_booking_extras_pkey" PRIMARY KEY ("booking_id")
);

-- CreateTable
CREATE TABLE "fitness_staff" (
    "id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "phone" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "resource_id" UUID,
    "status" TEXT NOT NULL DEFAULT 'invited',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fitness_staff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fitness_offline_sales" (
    "order_id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "what" TEXT NOT NULL,
    "customer_name" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "taken_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fitness_offline_sales_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "fitness_coupons" (
    "id" UUID NOT NULL,
    "venue_id" UUID,
    "code" TEXT NOT NULL,
    "percent_bps" INTEGER NOT NULL DEFAULT 0,
    "amount_paise" INTEGER NOT NULL DEFAULT 0,
    "minimum_paise" INTEGER NOT NULL DEFAULT 0,
    "from_day" DATE NOT NULL,
    "to_day" DATE NOT NULL,
    "max_uses" INTEGER NOT NULL DEFAULT 100,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fitness_coupons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fitness_coupon_uses" (
    "order_id" UUID NOT NULL,
    "coupon_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "discount_paise" INTEGER NOT NULL,
    "is_ours" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fitness_coupon_uses_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "fitness_profiles" (
    "customer_id" UUID NOT NULL,
    "height_cm" INTEGER,
    "target_grams" INTEGER,
    "goals" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "activity_level" TEXT NOT NULL DEFAULT '',
    "experience" TEXT NOT NULL DEFAULT '',
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fitness_profiles_pkey" PRIMARY KEY ("customer_id")
);

-- CreateTable
CREATE TABLE "fitness_measurements" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "venue_id" UUID,
    "assessor" TEXT NOT NULL DEFAULT '',
    "day" DATE NOT NULL,
    "weight_grams" INTEGER,
    "waist_mm" INTEGER,
    "body_fat_bps" INTEGER,
    "report" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fitness_measurements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fitness_shares" (
    "customer_id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fitness_shares_pkey" PRIMARY KEY ("customer_id","venue_id")
);

-- CreateIndex
CREATE INDEX "fitness_services_service_approval_status_idx" ON "fitness_services"("service", "approval_status");

-- CreateIndex
CREATE INDEX "fitness_offers_venue_id_idx" ON "fitness_offers"("venue_id");

-- CreateIndex
CREATE INDEX "fitness_offers_service_idx" ON "fitness_offers"("service");

-- CreateIndex
CREATE INDEX "fitness_packages_venue_id_end_day_idx" ON "fitness_packages"("venue_id", "end_day");

-- CreateIndex
CREATE INDEX "fitness_packages_batch_id_idx" ON "fitness_packages"("batch_id");

-- CreateIndex
CREATE INDEX "fitness_batches_venue_id_starts_at_idx" ON "fitness_batches"("venue_id", "starts_at");

-- CreateIndex
CREATE INDEX "fitness_batch_sessions_batch_id_idx" ON "fitness_batch_sessions"("batch_id");

-- CreateIndex
CREATE INDEX "fitness_booking_extras_package_id_idx" ON "fitness_booking_extras"("package_id");

-- CreateIndex
CREATE INDEX "fitness_staff_phone_idx" ON "fitness_staff"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "fitness_staff_venue_id_phone_key" ON "fitness_staff"("venue_id", "phone");

-- CreateIndex
CREATE INDEX "fitness_offline_sales_venue_id_created_at_idx" ON "fitness_offline_sales"("venue_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "fitness_coupons_code_key" ON "fitness_coupons"("code");

-- CreateIndex
CREATE INDEX "fitness_coupons_venue_id_idx" ON "fitness_coupons"("venue_id");

-- CreateIndex
CREATE INDEX "fitness_coupon_uses_coupon_id_customer_id_idx" ON "fitness_coupon_uses"("coupon_id", "customer_id");

-- CreateIndex
CREATE INDEX "fitness_coupon_uses_venue_id_idx" ON "fitness_coupon_uses"("venue_id");

-- CreateIndex
CREATE INDEX "fitness_measurements_customer_id_day_idx" ON "fitness_measurements"("customer_id", "day");

-- AddForeignKey
ALTER TABLE "fitness_services" ADD CONSTRAINT "fitness_services_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "fitness_venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_setups" ADD CONSTRAINT "fitness_setups_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "fitness_venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_plan_rules" ADD CONSTRAINT "fitness_plan_rules_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "fitness_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_membership_rules" ADD CONSTRAINT "fitness_membership_rules_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "fitness_memberships"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_offers" ADD CONSTRAINT "fitness_offers_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "fitness_venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_packages" ADD CONSTRAINT "fitness_packages_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_packages" ADD CONSTRAINT "fitness_packages_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "fitness_venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_packages" ADD CONSTRAINT "fitness_packages_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "fitness_offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_packages" ADD CONSTRAINT "fitness_packages_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "fitness_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_batches" ADD CONSTRAINT "fitness_batches_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "fitness_venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_batch_sessions" ADD CONSTRAINT "fitness_batch_sessions_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "fitness_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_batch_sessions" ADD CONSTRAINT "fitness_batch_sessions_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "fitness_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_batch_attendance" ADD CONSTRAINT "fitness_batch_attendance_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "fitness_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_batch_attendance" ADD CONSTRAINT "fitness_batch_attendance_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "fitness_packages"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_booking_extras" ADD CONSTRAINT "fitness_booking_extras_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "fitness_bookings"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_booking_extras" ADD CONSTRAINT "fitness_booking_extras_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "fitness_packages"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_staff" ADD CONSTRAINT "fitness_staff_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "fitness_venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_offline_sales" ADD CONSTRAINT "fitness_offline_sales_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "fitness_venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_coupons" ADD CONSTRAINT "fitness_coupons_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "fitness_venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_coupon_uses" ADD CONSTRAINT "fitness_coupon_uses_coupon_id_fkey" FOREIGN KEY ("coupon_id") REFERENCES "fitness_coupons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_measurements" ADD CONSTRAINT "fitness_measurements_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "fitness_venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_shares" ADD CONSTRAINT "fitness_shares_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "fitness_venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Venues that are already approved keep selling what they have. A venue made from now on chooses its services itself.
INSERT INTO "fitness_services" ("venue_id", "service", "is_on", "approval_status", "updated_at")
SELECT v."id", s."service", true, CASE WHEN v."approval_status" = 'approved' THEN 'approved' ELSE 'pending' END, CURRENT_TIMESTAMP
FROM "fitness_venues" v
JOIN LATERAL (
  SELECT 'gym_membership' AS "service" WHERE v."day_pass_paise" > 0 OR EXISTS (SELECT 1 FROM "fitness_plans" p WHERE p."venue_id" = v."id")
  UNION SELECT CASE
      WHEN c."category" IN ('cricket', 'football', 'badminton') THEN 'sports_coaching'
      WHEN c."category" IN ('aerobics', 'crossfit') THEN 'group_fitness'
      WHEN c."category" = 'court' THEN 'sports_facility'
      WHEN c."category" = 'training' THEN 'personal_training'
      ELSE c."category" END
    FROM "fitness_sessions" c WHERE c."venue_id" = v."id"
  UNION SELECT CASE WHEN r."kind" = 'trainer' THEN 'personal_training' ELSE 'sports_facility' END FROM "fitness_resources" r WHERE r."venue_id" = v."id"
) s ON true
ON CONFLICT DO NOTHING;
