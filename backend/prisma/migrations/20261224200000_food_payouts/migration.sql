-- CreateTable
CREATE TABLE "food_payouts" (
    "id" UUID NOT NULL,
    "party" TEXT NOT NULL,
    "party_id" UUID NOT NULL,
    "direction" TEXT NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "method" TEXT NOT NULL,
    "reference" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "period_from" DATE,
    "period_to" DATE,
    "reverses_id" UUID,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "food_payouts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "food_payouts_reverses_id_key" ON "food_payouts"("reverses_id");

-- CreateIndex
CREATE INDEX "food_payouts_party_party_id_created_at_idx" ON "food_payouts"("party", "party_id", "created_at");

-- CreateIndex
CREATE INDEX "food_payouts_created_at_idx" ON "food_payouts"("created_at");

-- AddForeignKey
ALTER TABLE "food_payouts" ADD CONSTRAINT "food_payouts_reverses_id_fkey" FOREIGN KEY ("reverses_id") REFERENCES "food_payouts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
