-- AlterTable
ALTER TABLE "home_service_categories" ADD COLUMN     "banner_image" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "description" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "home_service_items" ADD COLUMN     "details" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "home_service_professionals" ADD COLUMN     "account_id" UUID,
ADD COLUMN     "city" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "is_online" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "location_at" TIMESTAMPTZ(3),
ADD COLUMN     "longitude" DOUBLE PRECISION,
ADD COLUMN     "photo" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "home_service_bookings" ADD COLUMN     "extras" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "extras_paise" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "extras_status" TEXT NOT NULL DEFAULT 'none',
ADD COLUMN     "instant_fee_paise" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "is_instant" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "refused_by" UUID[] DEFAULT ARRAY[]::UUID[],
ADD COLUMN     "wallet_paise" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "home_service_withdrawals" (
    "id" UUID NOT NULL,
    "professional_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "pay_to" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'asked',
    "note" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answered_at" TIMESTAMPTZ(3),

    CONSTRAINT "home_service_withdrawals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "home_service_withdrawals_professional_id_idx" ON "home_service_withdrawals"("professional_id");

-- CreateIndex
CREATE INDEX "home_service_withdrawals_status_created_at_idx" ON "home_service_withdrawals"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "home_service_professionals_account_id_key" ON "home_service_professionals"("account_id");

