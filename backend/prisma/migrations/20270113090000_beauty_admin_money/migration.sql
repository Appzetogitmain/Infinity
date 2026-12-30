-- AlterTable
ALTER TABLE "beauty_appointments" ADD COLUMN     "coupon_code" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "coupon_id" UUID,
ADD COLUMN     "coupon_paise" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "beauty_sales" ADD COLUMN     "coupon_code" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "coupon_id" UUID,
ADD COLUMN     "coupon_paise" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "beauty_coupons" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "salon_id" UUID,
    "used_for" TEXT NOT NULL DEFAULT 'all',
    "discount_type" TEXT NOT NULL,
    "percent_bps" INTEGER NOT NULL DEFAULT 0,
    "flat_paise" INTEGER NOT NULL DEFAULT 0,
    "max_discount_paise" INTEGER NOT NULL DEFAULT 0,
    "min_order_paise" INTEGER NOT NULL DEFAULT 0,
    "is_first_order_only" BOOLEAN NOT NULL DEFAULT false,
    "usage_limit" INTEGER,
    "per_user_limit" INTEGER,
    "starts_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "is_listed" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "beauty_coupons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "beauty_withdrawals" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "pay_to" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'requested',
    "reason" TEXT NOT NULL DEFAULT '',
    "reference" TEXT NOT NULL DEFAULT '',
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "beauty_withdrawals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "beauty_coupons_code_key" ON "beauty_coupons"("code");

-- CreateIndex
CREATE INDEX "beauty_withdrawals_owner_id_created_at_idx" ON "beauty_withdrawals"("owner_id", "created_at");

-- CreateIndex
CREATE INDEX "beauty_withdrawals_status_created_at_idx" ON "beauty_withdrawals"("status", "created_at");

-- CreateIndex
CREATE INDEX "beauty_appointments_coupon_id_idx" ON "beauty_appointments"("coupon_id");

-- CreateIndex
CREATE INDEX "beauty_sales_coupon_id_idx" ON "beauty_sales"("coupon_id");

