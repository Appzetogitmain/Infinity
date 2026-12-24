-- CreateTable
CREATE TABLE "food_cashback_offers" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "cashback_type" TEXT NOT NULL,
    "percent_bps" INTEGER NOT NULL DEFAULT 0,
    "flat_paise" INTEGER NOT NULL DEFAULT 0,
    "max_cashback_paise" INTEGER NOT NULL DEFAULT 0,
    "min_order_paise" INTEGER NOT NULL DEFAULT 0,
    "per_user_limit" INTEGER,
    "is_first_order_only" BOOLEAN NOT NULL DEFAULT false,
    "starts_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "food_cashback_offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_hidden_coupons" (
    "coupon_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "food_hidden_coupons_pkey" PRIMARY KEY ("coupon_id")
);

-- CreateTable
CREATE TABLE "food_notifications" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "audience" TEXT NOT NULL,
    "account_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "recipient_count" INTEGER NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "food_notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "food_notifications_created_at_idx" ON "food_notifications"("created_at");
