-- AlterTable: a delivery partner can take a grocery order. Adds only; existing orders have none and pay 0.
ALTER TABLE "grocery_orders" ADD COLUMN     "driver_id" UUID,
ADD COLUMN     "rider_pay_paise" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "grocery_orders_driver_id_created_at_idx" ON "grocery_orders"("driver_id", "created_at");
