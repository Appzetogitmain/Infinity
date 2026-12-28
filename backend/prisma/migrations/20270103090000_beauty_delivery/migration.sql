-- Home delivery of Beauty products by a captain. Only new columns: no data changes.
ALTER TABLE "beauty_sales"
  ADD COLUMN "address" JSONB,
  ADD COLUMN "distance_km" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN "delivery_paise" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "rider_pay_paise" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "driver_id" UUID,
  ADD COLUMN "delivery_otp" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "otp_attempts" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX "beauty_sales_driver_id_created_at_idx" ON "beauty_sales"("driver_id", "created_at");
