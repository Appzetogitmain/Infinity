-- CreateTable
CREATE TABLE "food_bulk_orders" (
    "order_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "approval_minutes" INTEGER,
    "vehicle_types" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "food_bulk_orders_pkey" PRIMARY KEY ("order_id")
);

-- CreateIndex
CREATE INDEX "food_bulk_orders_created_at_idx" ON "food_bulk_orders"("created_at");
