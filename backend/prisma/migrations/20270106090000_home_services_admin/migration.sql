-- AlterTable
ALTER TABLE "home_service_professionals" ADD COLUMN     "credits" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "level" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "subscription_ends_at" TIMESTAMPTZ(3),
ADD COLUMN     "trained_at" TIMESTAMPTZ(3),
ADD COLUMN     "training_score" INTEGER,
ADD COLUMN     "zone_ids" UUID[] DEFAULT ARRAY[]::UUID[];

-- AlterTable
ALTER TABLE "home_service_bookings" ADD COLUMN     "booked_by" UUID,
ADD COLUMN     "credits_used" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "plan_paise" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "plan_purchase_id" UUID,
ADD COLUMN     "worker_id" UUID,
ADD COLUMN     "zone_id" UUID;

-- CreateTable
CREATE TABLE "home_service_zones" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "polygon" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_coming_soon" BOOLEAN NOT NULL DEFAULT false,
    "is_paused" BOOLEAN NOT NULL DEFAULT false,
    "paused_message" TEXT NOT NULL DEFAULT '',
    "cash_enabled" BOOLEAN NOT NULL DEFAULT true,
    "online_enabled" BOOLEAN NOT NULL DEFAULT true,
    "prices" JSONB NOT NULL DEFAULT '{}',
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "home_service_zones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "home_service_plans" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "tagline" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "price_paise" INTEGER NOT NULL,
    "days" INTEGER NOT NULL,
    "free_service_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "uses_each" INTEGER NOT NULL DEFAULT 1,
    "free_visits" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "home_service_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "home_service_plan_purchases" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "paid_paise" INTEGER NOT NULL,
    "free_service_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "uses_each" INTEGER NOT NULL,
    "free_visits" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "home_service_plan_purchases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "home_service_vouchers" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "uses" INTEGER NOT NULL,
    "used" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "expires_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "home_service_vouchers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "home_service_packs" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "price_paise" INTEGER NOT NULL,
    "credits" INTEGER NOT NULL DEFAULT 0,
    "days" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "home_service_packs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "home_service_credit_entries" (
    "id" UUID NOT NULL,
    "professional_id" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "home_service_credit_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "home_service_workers" (
    "id" UUID NOT NULL,
    "professional_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "home_service_workers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "home_service_leaves" (
    "id" UUID NOT NULL,
    "professional_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'asked',
    "note" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "home_service_leaves_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "home_service_videos" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "url" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "home_service_videos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "home_service_questions" (
    "id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "options" TEXT[],
    "answer" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "home_service_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "home_service_alerts" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "role" TEXT NOT NULL,
    "order_id" UUID,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(3),
    "note" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "home_service_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "home_service_notices" (
    "id" UUID NOT NULL,
    "audience" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "home_service_notices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "home_service_zones_name_key" ON "home_service_zones"("name");

-- CreateIndex
CREATE UNIQUE INDEX "home_service_plans_name_key" ON "home_service_plans"("name");

-- CreateIndex
CREATE INDEX "home_service_plan_purchases_account_id_ends_at_idx" ON "home_service_plan_purchases"("account_id", "ends_at");

-- CreateIndex
CREATE UNIQUE INDEX "home_service_vouchers_code_key" ON "home_service_vouchers"("code");

-- CreateIndex
CREATE INDEX "home_service_credit_entries_professional_id_created_at_idx" ON "home_service_credit_entries"("professional_id", "created_at");

-- CreateIndex
CREATE INDEX "home_service_workers_professional_id_idx" ON "home_service_workers"("professional_id");

-- CreateIndex
CREATE INDEX "home_service_leaves_professional_id_ends_at_idx" ON "home_service_leaves"("professional_id", "ends_at");

-- CreateIndex
CREATE INDEX "home_service_leaves_status_created_at_idx" ON "home_service_leaves"("status", "created_at");

-- CreateIndex
CREATE INDEX "home_service_alerts_resolved_at_created_at_idx" ON "home_service_alerts"("resolved_at", "created_at");

-- CreateIndex
CREATE INDEX "home_service_notices_audience_created_at_idx" ON "home_service_notices"("audience", "created_at");

-- CreateIndex
CREATE INDEX "home_service_bookings_plan_purchase_id_idx" ON "home_service_bookings"("plan_purchase_id");

-- AddForeignKey
ALTER TABLE "home_service_bookings" ADD CONSTRAINT "home_service_bookings_worker_id_fkey" FOREIGN KEY ("worker_id") REFERENCES "home_service_workers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "home_service_credit_entries" ADD CONSTRAINT "home_service_credit_entries_professional_id_fkey" FOREIGN KEY ("professional_id") REFERENCES "home_service_professionals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "home_service_workers" ADD CONSTRAINT "home_service_workers_professional_id_fkey" FOREIGN KEY ("professional_id") REFERENCES "home_service_professionals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "home_service_leaves" ADD CONSTRAINT "home_service_leaves_professional_id_fkey" FOREIGN KEY ("professional_id") REFERENCES "home_service_professionals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

