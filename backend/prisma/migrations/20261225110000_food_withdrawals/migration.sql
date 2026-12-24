-- CreateTable
CREATE TABLE "food_withdrawals" (
    "id" UUID NOT NULL,
    "restaurant_id" UUID NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'requested',
    "pay_to" TEXT NOT NULL,
    "account_holder" TEXT NOT NULL DEFAULT '',
    "account_number" TEXT NOT NULL DEFAULT '',
    "ifsc" TEXT NOT NULL DEFAULT '',
    "upi_id" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "rejection_reason" TEXT NOT NULL DEFAULT '',
    "requested_by" UUID NOT NULL,
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "payout_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "food_withdrawals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "food_withdrawals_payout_id_key" ON "food_withdrawals"("payout_id");

-- CreateIndex
CREATE INDEX "food_withdrawals_restaurant_id_created_at_idx" ON "food_withdrawals"("restaurant_id", "created_at");

-- CreateIndex
CREATE INDEX "food_withdrawals_status_created_at_idx" ON "food_withdrawals"("status", "created_at");
