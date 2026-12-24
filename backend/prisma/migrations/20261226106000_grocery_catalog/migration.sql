-- AlterTable
ALTER TABLE "grocery_packs" ADD COLUMN     "low_stock_at" INTEGER,
ADD COLUMN     "sku" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "grocery_products" ADD COLUMN     "approval_status" TEXT NOT NULL DEFAULT 'approved',
ADD COLUMN     "pending_edit" JSONB,
ADD COLUMN     "price_adjust_bps" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "rejection_reason" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "requested_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "grocery_stores" ADD COLUMN     "approval_status" TEXT NOT NULL DEFAULT 'approved',
ADD COLUMN     "rejection_reason" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "requested_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "grocery_stock_changes" (
    "id" UUID NOT NULL,
    "pack_id" UUID NOT NULL,
    "delta" INTEGER NOT NULL,
    "after" INTEGER,
    "reason" TEXT NOT NULL,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "grocery_stock_changes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grocery_price_runs" (
    "id" UUID NOT NULL,
    "key" UUID NOT NULL,
    "percent_bps" INTEGER NOT NULL,
    "store_id" UUID,
    "store_name" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL DEFAULT '',
    "category_id" UUID,
    "category_name" TEXT NOT NULL DEFAULT '',
    "products_changed" INTEGER NOT NULL,
    "products_skipped" INTEGER NOT NULL,
    "reverts_id" UUID,
    "reverted_at" TIMESTAMPTZ(3),
    "staff_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "grocery_price_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grocery_price_run_items" (
    "run_id" UUID NOT NULL,
    "pack_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "mrp_paise" INTEGER NOT NULL,
    "adjust_bps" INTEGER NOT NULL,
    "after_price_paise" INTEGER NOT NULL,
    "after_mrp_paise" INTEGER NOT NULL,

    CONSTRAINT "grocery_price_run_items_pkey" PRIMARY KEY ("run_id","pack_id")
);

-- CreateIndex
CREATE INDEX "grocery_packs_sku_idx" ON "grocery_packs"("sku");

-- CreateIndex
CREATE INDEX "grocery_products_approval_status_requested_at_idx" ON "grocery_products"("approval_status", "requested_at");

-- CreateIndex
CREATE INDEX "grocery_stores_approval_status_idx" ON "grocery_stores"("approval_status");

-- CreateIndex
CREATE INDEX "grocery_stock_changes_pack_id_created_at_idx" ON "grocery_stock_changes"("pack_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "grocery_price_runs_key_key" ON "grocery_price_runs"("key");

-- CreateIndex
CREATE UNIQUE INDEX "grocery_price_runs_reverts_id_key" ON "grocery_price_runs"("reverts_id");

-- CreateIndex
CREATE INDEX "grocery_price_runs_created_at_idx" ON "grocery_price_runs"("created_at");

-- AddForeignKey
ALTER TABLE "grocery_price_run_items" ADD CONSTRAINT "grocery_price_run_items_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "grocery_price_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
