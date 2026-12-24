-- CreateTable
CREATE TABLE "grocery_coupons" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "store_id" UUID,
    "discount_type" TEXT NOT NULL,
    "percent_bps" INTEGER NOT NULL DEFAULT 0,
    "flat_paise" INTEGER NOT NULL DEFAULT 0,
    "max_discount_paise" INTEGER NOT NULL DEFAULT 0,
    "min_order_paise" INTEGER NOT NULL DEFAULT 0,
    "is_first_order_only" BOOLEAN NOT NULL DEFAULT false,
    "usage_limit" INTEGER,
    "per_user_limit" INTEGER,
    "used_count" INTEGER NOT NULL DEFAULT 0,
    "start_day" TEXT,
    "end_day" TEXT,
    "show_in_cart" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "grocery_coupons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grocery_banners" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "image" TEXT NOT NULL,
    "link_type" TEXT NOT NULL DEFAULT 'none',
    "link_id" UUID,
    "start_day" TEXT,
    "end_day" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "grocery_banners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grocery_campaigns" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "start_day" TEXT NOT NULL,
    "end_day" TEXT NOT NULL,
    "start_time" TEXT NOT NULL,
    "end_time" TEXT NOT NULL,
    "pack_id" UUID,
    "price_paise" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "grocery_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grocery_cashback_offers" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "discount_type" TEXT NOT NULL,
    "percent_bps" INTEGER NOT NULL DEFAULT 0,
    "flat_paise" INTEGER NOT NULL DEFAULT 0,
    "max_discount_paise" INTEGER NOT NULL DEFAULT 0,
    "min_order_paise" INTEGER NOT NULL DEFAULT 0,
    "per_user_limit" INTEGER,
    "is_first_order_only" BOOLEAN NOT NULL DEFAULT false,
    "start_day" TEXT,
    "end_day" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "grocery_cashback_offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grocery_withdraw_methods" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "fields" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "grocery_withdraw_methods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grocery_withdrawals" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'requested',
    "pay_to" JSONB NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "rejection_reason" TEXT NOT NULL DEFAULT '',
    "requested_by" UUID NOT NULL,
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "paid_by" UUID,
    "paid_at" TIMESTAMPTZ(3),
    "reference" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "grocery_withdrawals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "grocery_coupons_code_key" ON "grocery_coupons"("code");

-- CreateIndex
CREATE INDEX "grocery_coupons_store_id_idx" ON "grocery_coupons"("store_id");

-- CreateIndex
CREATE INDEX "grocery_banners_is_active_sort_order_idx" ON "grocery_banners"("is_active", "sort_order");

-- CreateIndex
CREATE INDEX "grocery_campaigns_kind_created_at_idx" ON "grocery_campaigns"("kind", "created_at");

-- CreateIndex
CREATE INDEX "grocery_campaigns_pack_id_idx" ON "grocery_campaigns"("pack_id");

-- CreateIndex
CREATE INDEX "grocery_withdrawals_store_id_created_at_idx" ON "grocery_withdrawals"("store_id", "created_at");

-- CreateIndex
CREATE INDEX "grocery_withdrawals_status_created_at_idx" ON "grocery_withdrawals"("status", "created_at");
