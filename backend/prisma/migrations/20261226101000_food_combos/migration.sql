-- CreateTable
CREATE TABLE "food_combos" (
    "id" UUID NOT NULL,
    "restaurant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "image" TEXT NOT NULL DEFAULT '',
    "price_paise" INTEGER NOT NULL,
    "lines" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "starts_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "food_combos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "food_combos_restaurant_id_is_active_idx" ON "food_combos"("restaurant_id", "is_active");
