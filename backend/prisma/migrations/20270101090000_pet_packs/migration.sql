-- AlterTable
ALTER TABLE "pet_stays" ADD COLUMN     "pack_id" UUID;

-- CreateTable
CREATE TABLE "pet_pack_offers" (
    "id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "units" INTEGER NOT NULL,
    "valid_days" INTEGER NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_pack_offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_packs" (
    "order_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "pet_id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "space_id" UUID,
    "customer_name" TEXT NOT NULL,
    "customer_phone" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "units" INTEGER NOT NULL,
    "valid_days" INTEGER NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "commission_bps" INTEGER NOT NULL,
    "pay_by" TIMESTAMPTZ(3) NOT NULL,
    "ends_on" DATE,
    "paid_online_paise" INTEGER NOT NULL DEFAULT 0,
    "refund_paise" INTEGER NOT NULL DEFAULT 0,
    "cancel_reason" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_packs_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "pet_pack_entries" (
    "id" UUID NOT NULL,
    "pack_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "units" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "reference" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_pack_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pet_pack_offers_provider_id_idx" ON "pet_pack_offers"("provider_id");

-- CreateIndex
CREATE INDEX "pet_pack_offers_space_id_idx" ON "pet_pack_offers"("space_id");

-- CreateIndex
CREATE INDEX "pet_packs_provider_id_idx" ON "pet_packs"("provider_id");

-- CreateIndex
CREATE INDEX "pet_packs_pet_id_idx" ON "pet_packs"("pet_id");

-- CreateIndex
CREATE INDEX "pet_packs_space_id_idx" ON "pet_packs"("space_id");

-- CreateIndex
CREATE UNIQUE INDEX "pet_pack_entries_reference_key" ON "pet_pack_entries"("reference");

-- CreateIndex
CREATE INDEX "pet_pack_entries_pack_id_idx" ON "pet_pack_entries"("pack_id");

-- CreateIndex
CREATE INDEX "pet_stays_pack_id_idx" ON "pet_stays"("pack_id");

-- AddForeignKey
ALTER TABLE "pet_stays" ADD CONSTRAINT "pet_stays_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "pet_packs"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_pack_offers" ADD CONSTRAINT "pet_pack_offers_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_pack_offers" ADD CONSTRAINT "pet_pack_offers_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "pet_spaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_packs" ADD CONSTRAINT "pet_packs_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_packs" ADD CONSTRAINT "pet_packs_pet_id_fkey" FOREIGN KEY ("pet_id") REFERENCES "pet_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_packs" ADD CONSTRAINT "pet_packs_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_packs" ADD CONSTRAINT "pet_packs_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "pet_spaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_pack_entries" ADD CONSTRAINT "pet_pack_entries_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "pet_packs"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

