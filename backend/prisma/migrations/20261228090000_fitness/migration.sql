-- Fitness & Sports (M07), release 1. Adds tables only; no existing table changes.
-- CreateTable
CREATE TABLE "fitness_venues" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "venue_type" TEXT NOT NULL DEFAULT 'gym',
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
    "image" TEXT NOT NULL DEFAULT '',
    "facilities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "open_time" TEXT NOT NULL DEFAULT '',
    "close_time" TEXT NOT NULL DEFAULT '',
    "day_pass_paise" INTEGER NOT NULL DEFAULT 0,
    "commission_bps" INTEGER NOT NULL DEFAULT 0,
    "rating_sum" INTEGER NOT NULL DEFAULT 0,
    "rating_count" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "approval_status" TEXT NOT NULL DEFAULT 'pending',
    "rejection_reason" TEXT NOT NULL DEFAULT '',
    "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fitness_venues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fitness_plans" (
    "id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "months" INTEGER NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "joining_fee_paise" INTEGER NOT NULL DEFAULT 0,
    "freeze_days" INTEGER NOT NULL DEFAULT 0,
    "includes_classes" BOOLEAN NOT NULL DEFAULT false,
    "refund_unused" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fitness_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fitness_memberships" (
    "order_id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "customer_name" TEXT NOT NULL,
    "customer_phone" TEXT NOT NULL,
    "plan_name" TEXT NOT NULL,
    "months" INTEGER NOT NULL,
    "joining_fee_paise" INTEGER NOT NULL,
    "freeze_days" INTEGER NOT NULL,
    "includes_classes" BOOLEAN NOT NULL,
    "refund_unused" BOOLEAN NOT NULL,
    "commission_bps" INTEGER NOT NULL,
    "start_day" DATE NOT NULL,
    "end_day" DATE NOT NULL,
    "frozen_days" INTEGER NOT NULL DEFAULT 0,
    "freeze_from" DATE,
    "freeze_to" DATE,
    "payment_status" TEXT NOT NULL DEFAULT 'due',
    "pay_by" TIMESTAMPTZ(3) NOT NULL,
    "refund_paise" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fitness_memberships_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "fitness_sessions" (
    "id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "level" TEXT NOT NULL DEFAULT 'all',
    "entry" TEXT NOT NULL DEFAULT 'open',
    "trainer_name" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "capacity" INTEGER NOT NULL,
    "held" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'scheduled',
    "cancel_reason" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fitness_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fitness_bookings" (
    "order_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "venue_id" UUID NOT NULL,
    "session_id" UUID,
    "membership_id" UUID,
    "customer_name" TEXT NOT NULL,
    "customer_phone" TEXT NOT NULL,
    "guests" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "places" INTEGER NOT NULL DEFAULT 1,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "commission_bps" INTEGER NOT NULL,
    "payment_status" TEXT NOT NULL,
    "deadline_at" TIMESTAMPTZ(3),
    "refund_paise" INTEGER NOT NULL DEFAULT 0,
    "cancel_reason" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fitness_bookings_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "fitness_visits" (
    "id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "customer_name" TEXT NOT NULL,
    "what" TEXT NOT NULL,
    "people" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fitness_visits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fitness_payouts" (
    "id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "reference" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "paid_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fitness_payouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fitness_reviews" (
    "order_id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "customer_name" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fitness_reviews_pkey" PRIMARY KEY ("order_id")
);

-- CreateIndex
CREATE INDEX "fitness_venues_owner_id_idx" ON "fitness_venues"("owner_id");

-- CreateIndex
CREATE INDEX "fitness_venues_is_active_idx" ON "fitness_venues"("is_active");

-- CreateIndex
CREATE INDEX "fitness_plans_venue_id_idx" ON "fitness_plans"("venue_id");

-- CreateIndex
CREATE INDEX "fitness_memberships_venue_id_end_day_idx" ON "fitness_memberships"("venue_id", "end_day");

-- CreateIndex
CREATE INDEX "fitness_sessions_venue_id_starts_at_idx" ON "fitness_sessions"("venue_id", "starts_at");

-- CreateIndex
CREATE INDEX "fitness_sessions_starts_at_idx" ON "fitness_sessions"("starts_at");

-- CreateIndex
CREATE INDEX "fitness_bookings_session_id_created_at_idx" ON "fitness_bookings"("session_id", "created_at");

-- CreateIndex
CREATE INDEX "fitness_bookings_venue_id_starts_at_idx" ON "fitness_bookings"("venue_id", "starts_at");

-- CreateIndex
CREATE INDEX "fitness_bookings_membership_id_idx" ON "fitness_bookings"("membership_id");

-- CreateIndex
CREATE INDEX "fitness_visits_venue_id_created_at_idx" ON "fitness_visits"("venue_id", "created_at");

-- CreateIndex
CREATE INDEX "fitness_payouts_venue_id_created_at_idx" ON "fitness_payouts"("venue_id", "created_at");

-- CreateIndex
CREATE INDEX "fitness_reviews_venue_id_created_at_idx" ON "fitness_reviews"("venue_id", "created_at");

-- AddForeignKey
ALTER TABLE "fitness_plans" ADD CONSTRAINT "fitness_plans_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "fitness_venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_memberships" ADD CONSTRAINT "fitness_memberships_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_memberships" ADD CONSTRAINT "fitness_memberships_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "fitness_venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_memberships" ADD CONSTRAINT "fitness_memberships_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "fitness_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_sessions" ADD CONSTRAINT "fitness_sessions_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "fitness_venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_bookings" ADD CONSTRAINT "fitness_bookings_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_bookings" ADD CONSTRAINT "fitness_bookings_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "fitness_venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_bookings" ADD CONSTRAINT "fitness_bookings_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "fitness_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_bookings" ADD CONSTRAINT "fitness_bookings_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "fitness_memberships"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_visits" ADD CONSTRAINT "fitness_visits_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "fitness_venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_payouts" ADD CONSTRAINT "fitness_payouts_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "fitness_venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_reviews" ADD CONSTRAINT "fitness_reviews_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "fitness_bookings"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_reviews" ADD CONSTRAINT "fitness_reviews_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "fitness_venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

