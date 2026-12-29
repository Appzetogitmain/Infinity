-- CreateTable
CREATE TABLE "b2b_categories" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "image" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "b2b_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "b2b_banners" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "subtitle" TEXT NOT NULL DEFAULT '',
    "image" TEXT NOT NULL,
    "category_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "b2b_banners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "b2b_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "value" JSONB NOT NULL,

    CONSTRAINT "b2b_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "b2b_buyers" (
    "account_id" UUID NOT NULL,
    "phone" TEXT NOT NULL,
    "company_name" TEXT NOT NULL,
    "gstin" TEXT NOT NULL,
    "business_type" TEXT NOT NULL,
    "contact_name" TEXT NOT NULL,
    "email" TEXT NOT NULL DEFAULT '',
    "address" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "rejection_reason" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "b2b_buyers_pkey" PRIMARY KEY ("account_id")
);

-- CreateTable
CREATE TABLE "b2b_suppliers" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "phone" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "about" TEXT NOT NULL DEFAULT '',
    "logo" TEXT NOT NULL DEFAULT '',
    "gstin" TEXT NOT NULL DEFAULT '',
    "address" JSONB,
    "city" TEXT NOT NULL DEFAULT '',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_featured" BOOLEAN NOT NULL DEFAULT false,
    "commission_percent" DOUBLE PRECISION,
    "rating_sum" INTEGER NOT NULL DEFAULT 0,
    "rating_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "b2b_suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "b2b_products" (
    "id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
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
    "is_featured" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "rejection_reason" TEXT NOT NULL DEFAULT '',
    "sold_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "b2b_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "b2b_rfqs" (
    "id" UUID NOT NULL,
    "serial" SERIAL NOT NULL,
    "buyer_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "product_id" UUID,
    "title" TEXT NOT NULL,
    "details" TEXT NOT NULL DEFAULT '',
    "quantity" INTEGER NOT NULL,
    "unit" TEXT NOT NULL,
    "target_price_paise" INTEGER,
    "deliver_to" JSONB NOT NULL,
    "closes_at" TIMESTAMPTZ(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "order_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "b2b_rfqs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "b2b_rfq_suppliers" (
    "rfq_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "is_declined" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "b2b_rfq_suppliers_pkey" PRIMARY KEY ("rfq_id","supplier_id")
);

-- CreateTable
CREATE TABLE "b2b_quotes" (
    "id" UUID NOT NULL,
    "rfq_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "gst_percent" INTEGER NOT NULL,
    "hsn" TEXT NOT NULL,
    "freight_paise" INTEGER NOT NULL DEFAULT 0,
    "lead_days" INTEGER NOT NULL,
    "valid_until" TIMESTAMPTZ(3) NOT NULL,
    "counter_paise" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'sent',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "b2b_quotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "b2b_offers" (
    "id" UUID NOT NULL,
    "quote_id" UUID NOT NULL,
    "by" TEXT NOT NULL,
    "price_paise" INTEGER,
    "message" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "b2b_offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "b2b_orders" (
    "order_id" UUID NOT NULL,
    "serial" SERIAL NOT NULL,
    "buyer_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "quote_id" UUID,
    "buyer_party" JSONB NOT NULL,
    "supplier_party" JSONB NOT NULL,
    "deliver_to" JSONB NOT NULL,
    "lines" JSONB NOT NULL,
    "goods_paise" INTEGER NOT NULL,
    "gst_paise" INTEGER NOT NULL,
    "freight_paise" INTEGER NOT NULL DEFAULT 0,
    "commission_paise" INTEGER NOT NULL,
    "po_reference" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "payment_method" TEXT NOT NULL,
    "pay_by" TIMESTAMPTZ(3),
    "paid_at" TIMESTAMPTZ(3),
    "transfer_status" TEXT NOT NULL DEFAULT 'none',
    "transfer_reference" TEXT NOT NULL DEFAULT '',
    "transport" TEXT NOT NULL DEFAULT '',
    "tracking_number" TEXT NOT NULL DEFAULT '',
    "dispatched_at" TIMESTAMPTZ(3),
    "delivered_at" TIMESTAMPTZ(3),
    "invoice_number" TEXT NOT NULL DEFAULT '',
    "invoice_date" TIMESTAMPTZ(3),
    "cancel_reason" TEXT NOT NULL DEFAULT '',
    "rating" INTEGER,
    "review" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "b2b_orders_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "b2b_invoice_counters" (
    "supplier_id" UUID NOT NULL,
    "year" TEXT NOT NULL,
    "last" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "b2b_invoice_counters_pkey" PRIMARY KEY ("supplier_id","year")
);

-- CreateTable
CREATE TABLE "b2b_withdrawals" (
    "id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "pay_to" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'asked',
    "note" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answered_at" TIMESTAMPTZ(3),

    CONSTRAINT "b2b_withdrawals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "b2b_categories_name_key" ON "b2b_categories"("name");

-- CreateIndex
CREATE INDEX "b2b_buyers_status_created_at_idx" ON "b2b_buyers"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "b2b_suppliers_account_id_key" ON "b2b_suppliers"("account_id");

-- CreateIndex
CREATE INDEX "b2b_products_category_id_status_is_active_idx" ON "b2b_products"("category_id", "status", "is_active");

-- CreateIndex
CREATE INDEX "b2b_products_supplier_id_idx" ON "b2b_products"("supplier_id");

-- CreateIndex
CREATE INDEX "b2b_products_status_created_at_idx" ON "b2b_products"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "b2b_rfqs_serial_key" ON "b2b_rfqs"("serial");

-- CreateIndex
CREATE UNIQUE INDEX "b2b_rfqs_order_id_key" ON "b2b_rfqs"("order_id");

-- CreateIndex
CREATE INDEX "b2b_rfqs_buyer_id_created_at_idx" ON "b2b_rfqs"("buyer_id", "created_at");

-- CreateIndex
CREATE INDEX "b2b_rfq_suppliers_supplier_id_idx" ON "b2b_rfq_suppliers"("supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "b2b_quotes_rfq_id_supplier_id_key" ON "b2b_quotes"("rfq_id", "supplier_id");

-- CreateIndex
CREATE INDEX "b2b_offers_quote_id_created_at_idx" ON "b2b_offers"("quote_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "b2b_orders_serial_key" ON "b2b_orders"("serial");

-- CreateIndex
CREATE UNIQUE INDEX "b2b_orders_quote_id_key" ON "b2b_orders"("quote_id");

-- CreateIndex
CREATE INDEX "b2b_orders_buyer_id_idx" ON "b2b_orders"("buyer_id");

-- CreateIndex
CREATE INDEX "b2b_orders_supplier_id_idx" ON "b2b_orders"("supplier_id");

-- CreateIndex
CREATE INDEX "b2b_orders_transfer_status_idx" ON "b2b_orders"("transfer_status");

-- CreateIndex
CREATE INDEX "b2b_withdrawals_status_created_at_idx" ON "b2b_withdrawals"("status", "created_at");

-- CreateIndex
CREATE INDEX "b2b_withdrawals_supplier_id_idx" ON "b2b_withdrawals"("supplier_id");

-- AddForeignKey
ALTER TABLE "b2b_banners" ADD CONSTRAINT "b2b_banners_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "b2b_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_products" ADD CONSTRAINT "b2b_products_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "b2b_suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_products" ADD CONSTRAINT "b2b_products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "b2b_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_rfqs" ADD CONSTRAINT "b2b_rfqs_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "b2b_buyers"("account_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_rfqs" ADD CONSTRAINT "b2b_rfqs_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "b2b_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_rfq_suppliers" ADD CONSTRAINT "b2b_rfq_suppliers_rfq_id_fkey" FOREIGN KEY ("rfq_id") REFERENCES "b2b_rfqs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_rfq_suppliers" ADD CONSTRAINT "b2b_rfq_suppliers_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "b2b_suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_quotes" ADD CONSTRAINT "b2b_quotes_rfq_id_fkey" FOREIGN KEY ("rfq_id") REFERENCES "b2b_rfqs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_quotes" ADD CONSTRAINT "b2b_quotes_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "b2b_suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_offers" ADD CONSTRAINT "b2b_offers_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "b2b_quotes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_orders" ADD CONSTRAINT "b2b_orders_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_orders" ADD CONSTRAINT "b2b_orders_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "b2b_buyers"("account_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_orders" ADD CONSTRAINT "b2b_orders_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "b2b_suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_invoice_counters" ADD CONSTRAINT "b2b_invoice_counters_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "b2b_suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_withdrawals" ADD CONSTRAINT "b2b_withdrawals_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "b2b_suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
