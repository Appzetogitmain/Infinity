-- AlterTable
ALTER TABLE "health_doctors" ADD COLUMN     "online_fee_paise" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "online_modes" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "health_appointments" ADD COLUMN     "address" JSONB,
ADD COLUMN     "clinic_joined_at" TIMESTAMPTZ(3),
ADD COLUMN     "customer_joined_at" TIMESTAMPTZ(3),
ADD COLUMN     "mode" TEXT NOT NULL DEFAULT 'clinic',
ADD COLUMN     "offer_id" UUID,
ALTER COLUMN "doctor_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "health_reviews" ADD COLUMN     "offer_id" UUID,
ALTER COLUMN "doctor_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "health_offers" (
    "id" UUID NOT NULL,
    "place_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "about" TEXT NOT NULL DEFAULT '',
    "price_paise" INTEGER NOT NULL,
    "minutes" INTEGER NOT NULL,
    "travel_minutes" INTEGER NOT NULL DEFAULT 0,
    "radius_km" INTEGER NOT NULL,
    "units" UUID[],
    "tests" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "preparation" TEXT NOT NULL DEFAULT '',
    "council" TEXT NOT NULL DEFAULT '',
    "registration_number" TEXT NOT NULL DEFAULT '',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "rejection_reason" TEXT NOT NULL DEFAULT '',
    "rating_sum" INTEGER NOT NULL DEFAULT 0,
    "rating_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "health_offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "health_records" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "details" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "consent_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "health_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "health_record_shares" (
    "record_id" UUID NOT NULL,
    "appointment_id" UUID NOT NULL,
    "until" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "health_record_shares_pkey" PRIMARY KEY ("record_id","appointment_id")
);

-- CreateTable
CREATE TABLE "health_record_logs" (
    "id" UUID NOT NULL,
    "record_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "actor_id" UUID NOT NULL,
    "place_name" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "health_record_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "health_offers_place_id_idx" ON "health_offers"("place_id");

-- CreateIndex
CREATE INDEX "health_offers_status_kind_idx" ON "health_offers"("status", "kind");

-- CreateIndex
CREATE INDEX "health_records_customer_id_created_at_idx" ON "health_records"("customer_id", "created_at");

-- CreateIndex
CREATE INDEX "health_record_shares_appointment_id_idx" ON "health_record_shares"("appointment_id");

-- CreateIndex
CREATE INDEX "health_record_logs_record_id_created_at_idx" ON "health_record_logs"("record_id", "created_at");

-- CreateIndex
CREATE INDEX "health_appointments_offer_id_start_at_idx" ON "health_appointments"("offer_id", "start_at");

-- AddForeignKey
ALTER TABLE "health_offers" ADD CONSTRAINT "health_offers_place_id_fkey" FOREIGN KEY ("place_id") REFERENCES "health_places"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "health_appointments" ADD CONSTRAINT "health_appointments_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "health_offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "health_reviews" ADD CONSTRAINT "health_reviews_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "health_offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "health_record_shares" ADD CONSTRAINT "health_record_shares_record_id_fkey" FOREIGN KEY ("record_id") REFERENCES "health_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "health_record_shares" ADD CONSTRAINT "health_record_shares_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "health_appointments"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

