-- Fitness & Sports (M07), release 2. Adds tables only; no existing table changes.
-- CreateTable
CREATE TABLE "fitness_resources" (
    "id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "parent_id" UUID,
    "name" TEXT NOT NULL,
    "about" TEXT NOT NULL DEFAULT '',
    "image" TEXT NOT NULL DEFAULT '',
    "skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "capacity" INTEGER NOT NULL DEFAULT 1,
    "price_paise" INTEGER NOT NULL,
    "peak_price_paise" INTEGER NOT NULL DEFAULT 0,
    "peak_from" TEXT NOT NULL DEFAULT '',
    "peak_to" TEXT NOT NULL DEFAULT '',
    "slot_minutes" INTEGER NOT NULL DEFAULT 60,
    "gap_minutes" INTEGER NOT NULL DEFAULT 0,
    "open_time" TEXT NOT NULL,
    "close_time" TEXT NOT NULL,
    "days" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "certificate" TEXT NOT NULL DEFAULT '',
    "child_safe" BOOLEAN NOT NULL DEFAULT false,
    "approval_status" TEXT NOT NULL DEFAULT 'pending',
    "rejection_reason" TEXT NOT NULL DEFAULT '',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fitness_resources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fitness_resource_uses" (
    "session_id" UUID NOT NULL,
    "resource_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fitness_resource_uses_pkey" PRIMARY KEY ("session_id","resource_id")
);

-- CreateTable
CREATE TABLE "fitness_closures" (
    "id" UUID NOT NULL,
    "resource_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fitness_closures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fitness_session_details" (
    "session_id" UUID NOT NULL,
    "min_age" INTEGER,
    "max_age" INTEGER,
    "coaches" INTEGER NOT NULL DEFAULT 0,
    "learners_per_coach" INTEGER NOT NULL DEFAULT 0,
    "safety" TEXT NOT NULL DEFAULT '',
    "online_url" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "fitness_session_details_pkey" PRIMARY KEY ("session_id")
);

-- CreateTable
CREATE TABLE "fitness_learners" (
    "booking_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "age" INTEGER NOT NULL,
    "guardian_name" TEXT NOT NULL DEFAULT '',
    "guardian_phone" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "fitness_learners_pkey" PRIMARY KEY ("booking_id")
);

-- CreateTable
CREATE TABLE "fitness_upgrades" (
    "to_id" UUID NOT NULL,
    "from_id" UUID NOT NULL,
    "credit_paise" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fitness_upgrades_pkey" PRIMARY KEY ("to_id")
);

-- CreateIndex
CREATE INDEX "fitness_resources_venue_id_kind_idx" ON "fitness_resources"("venue_id", "kind");

-- CreateIndex
CREATE INDEX "fitness_resources_kind_approval_status_idx" ON "fitness_resources"("kind", "approval_status");

-- CreateIndex
CREATE INDEX "fitness_resource_uses_resource_id_starts_at_idx" ON "fitness_resource_uses"("resource_id", "starts_at");

-- CreateIndex
CREATE INDEX "fitness_closures_resource_id_ends_at_idx" ON "fitness_closures"("resource_id", "ends_at");

-- CreateIndex
CREATE INDEX "fitness_upgrades_from_id_idx" ON "fitness_upgrades"("from_id");

-- AddForeignKey
ALTER TABLE "fitness_resources" ADD CONSTRAINT "fitness_resources_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "fitness_venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_resources" ADD CONSTRAINT "fitness_resources_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "fitness_resources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_resource_uses" ADD CONSTRAINT "fitness_resource_uses_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "fitness_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_resource_uses" ADD CONSTRAINT "fitness_resource_uses_resource_id_fkey" FOREIGN KEY ("resource_id") REFERENCES "fitness_resources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_closures" ADD CONSTRAINT "fitness_closures_resource_id_fkey" FOREIGN KEY ("resource_id") REFERENCES "fitness_resources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_session_details" ADD CONSTRAINT "fitness_session_details_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "fitness_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_learners" ADD CONSTRAINT "fitness_learners_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "fitness_bookings"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_upgrades" ADD CONSTRAINT "fitness_upgrades_to_id_fkey" FOREIGN KEY ("to_id") REFERENCES "fitness_memberships"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_upgrades" ADD CONSTRAINT "fitness_upgrades_from_id_fkey" FOREIGN KEY ("from_id") REFERENCES "fitness_memberships"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

