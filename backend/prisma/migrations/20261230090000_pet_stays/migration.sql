-- AlterTable
ALTER TABLE "pet_health_records" ADD COLUMN     "vaccine" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "pet_providers" ADD COLUMN     "stay_cancels" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "pet_spaces" (
    "id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "about" TEXT NOT NULL DEFAULT '',
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "species" TEXT[],
    "sizes" TEXT[],
    "count" INTEGER NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "vaccines" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "opens_at" TEXT NOT NULL,
    "closes_at" TEXT NOT NULL,
    "late_fee_paise" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_spaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_stays" (
    "order_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "pet_id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "customer_name" TEXT NOT NULL,
    "customer_phone" TEXT NOT NULL,
    "first_day" DATE NOT NULL,
    "last_day" DATE NOT NULL,
    "night_paise" INTEGER NOT NULL,
    "late_fee_paise" INTEGER NOT NULL,
    "food_plan" TEXT NOT NULL,
    "medicine" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "vet_name" TEXT NOT NULL,
    "vet_phone" TEXT NOT NULL,
    "vet_limit_paise" INTEGER NOT NULL,
    "reply_by" TIMESTAMPTZ(3) NOT NULL,
    "pay_by" TIMESTAMPTZ(3),
    "commission_bps" INTEGER NOT NULL,
    "start_code" TEXT NOT NULL,
    "start_code_attempts" INTEGER NOT NULL DEFAULT 0,
    "return_code" TEXT NOT NULL,
    "return_code_attempts" INTEGER NOT NULL DEFAULT 0,
    "checked_in_at" TIMESTAMPTZ(3),
    "handover_note" TEXT NOT NULL DEFAULT '',
    "handover_photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "report" TEXT NOT NULL DEFAULT '',
    "return_photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "returned_at" TIMESTAMPTZ(3),
    "returned_to" TEXT NOT NULL DEFAULT '',
    "payment_status" TEXT NOT NULL DEFAULT 'due',
    "paid_online_paise" INTEGER NOT NULL DEFAULT 0,
    "refund_paise" INTEGER NOT NULL DEFAULT 0,
    "cancel_reason" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_stays_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "pet_stay_lines" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'approved',
    "receipt" TEXT NOT NULL DEFAULT '',
    "answered_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_stay_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_stay_updates" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "note" TEXT NOT NULL,
    "photos" TEXT[],
    "ate" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_stay_updates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_stay_contacts" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "is_backup" BOOLEAN NOT NULL,
    "may_collect" BOOLEAN NOT NULL,

    CONSTRAINT "pet_stay_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pet_spaces_provider_id_idx" ON "pet_spaces"("provider_id");

-- CreateIndex
CREATE INDEX "pet_stays_space_id_first_day_idx" ON "pet_stays"("space_id", "first_day");

-- CreateIndex
CREATE INDEX "pet_stays_provider_id_first_day_idx" ON "pet_stays"("provider_id", "first_day");

-- CreateIndex
CREATE INDEX "pet_stays_pet_id_idx" ON "pet_stays"("pet_id");

-- CreateIndex
CREATE INDEX "pet_stay_lines_order_id_idx" ON "pet_stay_lines"("order_id");

-- CreateIndex
CREATE INDEX "pet_stay_updates_order_id_day_idx" ON "pet_stay_updates"("order_id", "day");

-- CreateIndex
CREATE INDEX "pet_stay_contacts_order_id_idx" ON "pet_stay_contacts"("order_id");

-- AddForeignKey
ALTER TABLE "pet_spaces" ADD CONSTRAINT "pet_spaces_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_stays" ADD CONSTRAINT "pet_stays_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_stays" ADD CONSTRAINT "pet_stays_pet_id_fkey" FOREIGN KEY ("pet_id") REFERENCES "pet_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_stays" ADD CONSTRAINT "pet_stays_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_stays" ADD CONSTRAINT "pet_stays_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "pet_spaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_stay_lines" ADD CONSTRAINT "pet_stay_lines_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pet_stays"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_stay_updates" ADD CONSTRAINT "pet_stay_updates_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pet_stays"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_stay_contacts" ADD CONSTRAINT "pet_stay_contacts_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pet_stays"("order_id") ON DELETE CASCADE ON UPDATE CASCADE;
