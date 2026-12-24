-- CreateTable
CREATE TABLE "grocery_stores" (
    "id" UUID NOT NULL,
    "owner_id" UUID,
    "name" TEXT NOT NULL,
    "store_type" TEXT NOT NULL DEFAULT 'grocery',
    "owner_name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "address_line" TEXT NOT NULL,
    "area" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "pincode" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "image" TEXT NOT NULL DEFAULT '',
    "open_time" TEXT NOT NULL DEFAULT '',
    "close_time" TEXT NOT NULL DEFAULT '',
    "delivery_minutes" INTEGER NOT NULL DEFAULT 30,
    "min_order_paise" INTEGER NOT NULL DEFAULT 0,
    "service_radius_km" DOUBLE PRECISION,
    "commission_bps" INTEGER NOT NULL DEFAULT 0,
    "is_accepting_orders" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "grocery_stores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grocery_categories" (
    "id" UUID NOT NULL,
    "parent_id" UUID,
    "name" TEXT NOT NULL,
    "image" TEXT NOT NULL DEFAULT '',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "grocery_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grocery_products" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "brand" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "image" TEXT NOT NULL DEFAULT '',
    "is_available" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "grocery_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grocery_packs" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "mrp_paise" INTEGER NOT NULL DEFAULT 0,
    "stock" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "grocery_packs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grocery_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "grocery_settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "grocery_orders" (
    "order_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "store_id" UUID NOT NULL,
    "customer_name" TEXT NOT NULL,
    "customer_phone" TEXT NOT NULL,
    "address" JSONB NOT NULL,
    "distance_km" DOUBLE PRECISION NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "bill" JSONB NOT NULL,
    "payment_method" TEXT NOT NULL,
    "payment_status" TEXT NOT NULL,
    "delivery_otp" TEXT NOT NULL,
    "otp_attempts" INTEGER NOT NULL DEFAULT 0,
    "commission_paise" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "grocery_orders_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "grocery_order_items" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "pack_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "pack_label" TEXT NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "sort_order" INTEGER NOT NULL,

    CONSTRAINT "grocery_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "grocery_stores_is_active_idx" ON "grocery_stores"("is_active");

-- CreateIndex
CREATE INDEX "grocery_categories_parent_id_sort_order_idx" ON "grocery_categories"("parent_id", "sort_order");

-- CreateIndex
CREATE INDEX "grocery_products_store_id_category_id_idx" ON "grocery_products"("store_id", "category_id");

-- CreateIndex
CREATE INDEX "grocery_products_category_id_idx" ON "grocery_products"("category_id");

-- CreateIndex
CREATE INDEX "grocery_packs_product_id_idx" ON "grocery_packs"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "grocery_orders_number_key" ON "grocery_orders"("number");

-- CreateIndex
CREATE INDEX "grocery_orders_store_id_created_at_idx" ON "grocery_orders"("store_id", "created_at");

-- CreateIndex
CREATE INDEX "grocery_order_items_order_id_idx" ON "grocery_order_items"("order_id");

-- AddForeignKey
ALTER TABLE "grocery_categories" ADD CONSTRAINT "grocery_categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "grocery_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grocery_products" ADD CONSTRAINT "grocery_products_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "grocery_stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grocery_products" ADD CONSTRAINT "grocery_products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "grocery_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grocery_packs" ADD CONSTRAINT "grocery_packs_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "grocery_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grocery_orders" ADD CONSTRAINT "grocery_orders_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grocery_orders" ADD CONSTRAINT "grocery_orders_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "grocery_stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grocery_order_items" ADD CONSTRAINT "grocery_order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "grocery_orders"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;
