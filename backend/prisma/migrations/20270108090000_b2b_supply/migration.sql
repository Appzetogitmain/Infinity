-- AlterTable
ALTER TABLE "b2b_products" ADD COLUMN     "bought_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "buy_price_paise" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "stock_item_id" UUID;

-- AlterTable
ALTER TABLE "b2b_quotes" ADD COLUMN     "product_id" UUID;

-- AlterTable
ALTER TABLE "b2b_orders" ADD COLUMN     "arrived_at" TIMESTAMPTZ(3),
ADD COLUMN     "discount_paise" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "problem" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "b2b_stock_items" (
    "id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "brand" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "images" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "unit" TEXT NOT NULL,
    "moq" INTEGER NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "tiers" JSONB NOT NULL DEFAULT '[]',
    "gst_percent" INTEGER NOT NULL,
    "hsn" TEXT NOT NULL,
    "stock" INTEGER NOT NULL,
    "lead_days" INTEGER NOT NULL DEFAULT 3,
    "specs" JSONB NOT NULL DEFAULT '[]',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sold_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "b2b_stock_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "b2b_purchases" (
    "order_id" UUID NOT NULL,
    "serial" SERIAL NOT NULL,
    "supplier_id" UUID NOT NULL,
    "deliver_to" JSONB NOT NULL,
    "lines" JSONB NOT NULL,
    "goods_paise" INTEGER NOT NULL,
    "discount_paise" INTEGER NOT NULL DEFAULT 0,
    "gst_paise" INTEGER NOT NULL,
    "advance_paise" INTEGER NOT NULL,
    "paid_paise" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT NOT NULL DEFAULT '',
    "transfer_status" TEXT NOT NULL DEFAULT 'none',
    "transfer_reference" TEXT NOT NULL DEFAULT '',
    "transport" TEXT NOT NULL DEFAULT '',
    "tracking_number" TEXT NOT NULL DEFAULT '',
    "problem" TEXT NOT NULL DEFAULT '',
    "cancel_reason" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "b2b_purchases_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "b2b_promotions" (
    "id" UUID NOT NULL,
    "supplier_id" UUID,
    "title" TEXT NOT NULL,
    "percent" INTEGER NOT NULL,
    "min_order_paise" INTEGER NOT NULL DEFAULT 0,
    "max_discount_paise" INTEGER,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "b2b_promotions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "b2b_stock_items_category_id_is_active_idx" ON "b2b_stock_items"("category_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "b2b_purchases_serial_key" ON "b2b_purchases"("serial");

-- CreateIndex
CREATE INDEX "b2b_purchases_supplier_id_idx" ON "b2b_purchases"("supplier_id");

-- CreateIndex
CREATE INDEX "b2b_purchases_transfer_status_idx" ON "b2b_purchases"("transfer_status");

-- CreateIndex
CREATE INDEX "b2b_promotions_supplier_id_ends_at_idx" ON "b2b_promotions"("supplier_id", "ends_at");

-- CreateIndex
CREATE UNIQUE INDEX "b2b_products_supplier_id_stock_item_id_key" ON "b2b_products"("supplier_id", "stock_item_id");

-- AddForeignKey
ALTER TABLE "b2b_stock_items" ADD CONSTRAINT "b2b_stock_items_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "b2b_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_products" ADD CONSTRAINT "b2b_products_stock_item_id_fkey" FOREIGN KEY ("stock_item_id") REFERENCES "b2b_stock_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_quotes" ADD CONSTRAINT "b2b_quotes_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "b2b_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_purchases" ADD CONSTRAINT "b2b_purchases_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_purchases" ADD CONSTRAINT "b2b_purchases_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "b2b_suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_promotions" ADD CONSTRAINT "b2b_promotions_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "b2b_suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

