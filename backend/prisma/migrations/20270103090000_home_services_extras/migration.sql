-- AlterTable
ALTER TABLE "home_service_categories" ADD COLUMN     "parent_id" UUID;

-- AlterTable
ALTER TABLE "home_service_groups" ADD COLUMN     "image" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "home_service_bookings" ADD COLUMN     "coupon_code" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "discount_paise" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "done_code" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "start_code" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "home_service_coupons" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "percent" INTEGER NOT NULL DEFAULT 0,
    "flat_paise" INTEGER NOT NULL DEFAULT 0,
    "max_discount_paise" INTEGER NOT NULL DEFAULT 0,
    "min_items_paise" INTEGER NOT NULL DEFAULT 0,
    "per_customer" INTEGER NOT NULL DEFAULT 1,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "expires_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "home_service_coupons_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "home_service_coupons_code_key" ON "home_service_coupons"("code");

-- CreateIndex
CREATE INDEX "home_service_bookings_coupon_code_idx" ON "home_service_bookings"("coupon_code");

-- AddForeignKey
ALTER TABLE "home_service_categories" ADD CONSTRAINT "home_service_categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "home_service_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

