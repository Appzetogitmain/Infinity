-- Warehousing & Fulfilment (M09), Release 1. Only new tables: nothing that exists is changed.

-- CreateTable
CREATE TABLE "warehouses" (
    "id" UUID NOT NULL,
    "owner_id" UUID,
    "name" TEXT NOT NULL,
    "contact_name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "about" TEXT NOT NULL DEFAULT '',
    "address_line" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "pincode" TEXT NOT NULL,
    "approval_status" TEXT NOT NULL DEFAULT 'pending',
    "rejection_reason" TEXT NOT NULL DEFAULT '',
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "warehouses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_staff" (
    "id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "phone" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'invited',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "warehouse_staff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_zones" (
    "id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "units" INTEGER NOT NULL,
    "goods" TEXT[],
    "rate_paise" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_zones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_bins" (
    "id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "zone_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "max_grams" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_bins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_sellers" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "business_name" TEXT NOT NULL,
    "contact_name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT NOT NULL DEFAULT '',
    "gstin" TEXT NOT NULL DEFAULT '',
    "address_line" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "pincode" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "warehouse_sellers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_contracts" (
    "order_id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "zone_id" UUID NOT NULL,
    "seller_id" UUID NOT NULL,
    "goods_type" TEXT NOT NULL,
    "goods" TEXT NOT NULL,
    "units" INTEGER NOT NULL,
    "start_day" DATE NOT NULL,
    "end_day" DATE,
    "storage_paise" INTEGER NOT NULL DEFAULT 0,
    "handling_paise" INTEGER NOT NULL DEFAULT 0,
    "order_paise" INTEGER NOT NULL DEFAULT 0,
    "item_paise" INTEGER NOT NULL DEFAULT 0,
    "deposit_paise" INTEGER NOT NULL DEFAULT 0,
    "notice_days" INTEGER NOT NULL DEFAULT 0,
    "terms" TEXT NOT NULL DEFAULT '',
    "quote_until" TIMESTAMPTZ(3),
    "accepted_at" TIMESTAMPTZ(3),
    "paid_paise" INTEGER NOT NULL DEFAULT 0,
    "notice_ends_on" DATE,
    "dues_paise" INTEGER NOT NULL DEFAULT 0,
    "dues_note" TEXT NOT NULL DEFAULT '',
    "returned_paise" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_contracts_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "warehouse_usage" (
    "contract_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "units" INTEGER NOT NULL,
    "bins_used" INTEGER NOT NULL,
    "items" INTEGER NOT NULL,

    CONSTRAINT "warehouse_usage_pkey" PRIMARY KEY ("contract_id","day")
);

-- CreateTable
CREATE TABLE "warehouse_products" (
    "id" UUID NOT NULL,
    "seller_id" UUID NOT NULL,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "barcode" TEXT NOT NULL DEFAULT '',
    "goods_type" TEXT NOT NULL,
    "has_expiry" BOOLEAN NOT NULL DEFAULT false,
    "unit_grams" INTEGER NOT NULL DEFAULT 0,
    "low_stock_at" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "warehouse_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_batches" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "code" TEXT NOT NULL DEFAULT '',
    "expires_on" DATE,
    "is_blocked" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_stock" (
    "id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "bin_id" UUID NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'good',
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "reserved" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_stock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_movements" (
    "id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "state" TEXT NOT NULL,
    "from_bin_id" UUID,
    "to_bin_id" UUID,
    "quantity" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "order_id" UUID,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_scans" (
    "id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_scans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_inbounds" (
    "order_id" UUID NOT NULL,
    "contract_id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "seller_id" UUID NOT NULL,
    "expected_at" TIMESTAMPTZ(3) NOT NULL,
    "vehicle" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "answer_note" TEXT NOT NULL DEFAULT '',
    "arrived_at" TIMESTAMPTZ(3),
    "checked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_inbounds_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "warehouse_inbound_lines" (
    "id" UUID NOT NULL,
    "inbound_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "batch_id" UUID,
    "planned" INTEGER NOT NULL DEFAULT 0,
    "good" INTEGER NOT NULL DEFAULT 0,
    "damaged" INTEGER NOT NULL DEFAULT 0,
    "good_placed" INTEGER NOT NULL DEFAULT 0,
    "damaged_placed" INTEGER NOT NULL DEFAULT 0,
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_inbound_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_orders" (
    "order_id" UUID NOT NULL,
    "seller_id" UUID NOT NULL,
    "warehouse_id" UUID,
    "channel" TEXT NOT NULL,
    "external_id" TEXT NOT NULL,
    "ship_name" TEXT NOT NULL,
    "ship_phone" TEXT NOT NULL,
    "ship_address" TEXT NOT NULL,
    "ship_city" TEXT NOT NULL,
    "ship_state" TEXT NOT NULL,
    "ship_pincode" TEXT NOT NULL,
    "is_urgent" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT NOT NULL DEFAULT '',
    "hold_reason" TEXT NOT NULL DEFAULT '',
    "held_for" TEXT NOT NULL DEFAULT '',
    "pick_list_id" UUID,
    "proof" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_orders_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "warehouse_order_lines" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_order_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_allocations" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "line_id" UUID NOT NULL,
    "stock_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "picked" INTEGER NOT NULL DEFAULT 0,
    "returned" INTEGER NOT NULL DEFAULT 0,
    "is_open" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_pick_lists" (
    "id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "picker_id" UUID NOT NULL,
    "picker_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_pick_lists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_parcels" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "box" TEXT NOT NULL,
    "grams" INTEGER NOT NULL,
    "items" JSONB NOT NULL,
    "dispatch_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_parcels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_dispatches" (
    "id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "carrier" TEXT NOT NULL,
    "vehicle" TEXT NOT NULL DEFAULT '',
    "seal" TEXT NOT NULL DEFAULT '',
    "handed_to" TEXT NOT NULL DEFAULT '',
    "handed_at" TIMESTAMPTZ(3),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_dispatches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_count_tasks" (
    "id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "bin_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "closed_by" UUID,
    "closed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_count_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "warehouses_owner_id_idx" ON "warehouses"("owner_id");

-- CreateIndex
CREATE INDEX "warehouse_staff_phone_idx" ON "warehouse_staff"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_staff_warehouse_id_phone_key" ON "warehouse_staff"("warehouse_id", "phone");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_zones_warehouse_id_code_key" ON "warehouse_zones"("warehouse_id", "code");

-- CreateIndex
CREATE INDEX "warehouse_bins_zone_id_idx" ON "warehouse_bins"("zone_id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_bins_warehouse_id_code_key" ON "warehouse_bins"("warehouse_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_sellers_account_id_key" ON "warehouse_sellers"("account_id");

-- CreateIndex
CREATE INDEX "warehouse_contracts_zone_id_idx" ON "warehouse_contracts"("zone_id");

-- CreateIndex
CREATE INDEX "warehouse_contracts_warehouse_id_idx" ON "warehouse_contracts"("warehouse_id");

-- CreateIndex
CREATE INDEX "warehouse_contracts_seller_id_idx" ON "warehouse_contracts"("seller_id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_products_seller_id_sku_key" ON "warehouse_products"("seller_id", "sku");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_batches_product_id_code_key" ON "warehouse_batches"("product_id", "code");

-- CreateIndex
CREATE INDEX "warehouse_stock_product_id_idx" ON "warehouse_stock"("product_id");

-- CreateIndex
CREATE INDEX "warehouse_stock_warehouse_id_idx" ON "warehouse_stock"("warehouse_id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_stock_bin_id_batch_id_state_key" ON "warehouse_stock"("bin_id", "batch_id", "state");

-- CreateIndex
CREATE INDEX "warehouse_movements_warehouse_id_created_at_idx" ON "warehouse_movements"("warehouse_id", "created_at");

-- CreateIndex
CREATE INDEX "warehouse_movements_product_id_created_at_idx" ON "warehouse_movements"("product_id", "created_at");

-- CreateIndex
CREATE INDEX "warehouse_inbounds_warehouse_id_idx" ON "warehouse_inbounds"("warehouse_id");

-- CreateIndex
CREATE INDEX "warehouse_inbounds_seller_id_idx" ON "warehouse_inbounds"("seller_id");

-- CreateIndex
CREATE INDEX "warehouse_inbounds_contract_id_idx" ON "warehouse_inbounds"("contract_id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_inbound_lines_inbound_id_batch_id_key" ON "warehouse_inbound_lines"("inbound_id", "batch_id");

-- CreateIndex
CREATE INDEX "warehouse_orders_warehouse_id_idx" ON "warehouse_orders"("warehouse_id");

-- CreateIndex
CREATE INDEX "warehouse_orders_pick_list_id_idx" ON "warehouse_orders"("pick_list_id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_orders_seller_id_channel_external_id_key" ON "warehouse_orders"("seller_id", "channel", "external_id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_order_lines_order_id_product_id_key" ON "warehouse_order_lines"("order_id", "product_id");

-- CreateIndex
CREATE INDEX "warehouse_allocations_order_id_idx" ON "warehouse_allocations"("order_id");

-- CreateIndex
CREATE INDEX "warehouse_allocations_stock_id_idx" ON "warehouse_allocations"("stock_id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_pick_lists_code_key" ON "warehouse_pick_lists"("code");

-- CreateIndex
CREATE INDEX "warehouse_pick_lists_warehouse_id_created_at_idx" ON "warehouse_pick_lists"("warehouse_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_parcels_code_key" ON "warehouse_parcels"("code");

-- CreateIndex
CREATE INDEX "warehouse_parcels_order_id_idx" ON "warehouse_parcels"("order_id");

-- CreateIndex
CREATE INDEX "warehouse_parcels_dispatch_id_idx" ON "warehouse_parcels"("dispatch_id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_dispatches_code_key" ON "warehouse_dispatches"("code");

-- CreateIndex
CREATE INDEX "warehouse_dispatches_warehouse_id_created_at_idx" ON "warehouse_dispatches"("warehouse_id", "created_at");

-- CreateIndex
CREATE INDEX "warehouse_count_tasks_warehouse_id_closed_at_idx" ON "warehouse_count_tasks"("warehouse_id", "closed_at");

-- AddForeignKey
ALTER TABLE "warehouse_staff" ADD CONSTRAINT "warehouse_staff_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_zones" ADD CONSTRAINT "warehouse_zones_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_bins" ADD CONSTRAINT "warehouse_bins_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_bins" ADD CONSTRAINT "warehouse_bins_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "warehouse_zones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_contracts" ADD CONSTRAINT "warehouse_contracts_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_contracts" ADD CONSTRAINT "warehouse_contracts_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_contracts" ADD CONSTRAINT "warehouse_contracts_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "warehouse_zones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_contracts" ADD CONSTRAINT "warehouse_contracts_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "warehouse_sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_usage" ADD CONSTRAINT "warehouse_usage_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "warehouse_contracts"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_products" ADD CONSTRAINT "warehouse_products_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "warehouse_sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_batches" ADD CONSTRAINT "warehouse_batches_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "warehouse_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_stock" ADD CONSTRAINT "warehouse_stock_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_stock" ADD CONSTRAINT "warehouse_stock_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "warehouse_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_stock" ADD CONSTRAINT "warehouse_stock_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "warehouse_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_stock" ADD CONSTRAINT "warehouse_stock_bin_id_fkey" FOREIGN KEY ("bin_id") REFERENCES "warehouse_bins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_movements" ADD CONSTRAINT "warehouse_movements_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_movements" ADD CONSTRAINT "warehouse_movements_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "warehouse_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_movements" ADD CONSTRAINT "warehouse_movements_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "warehouse_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_inbounds" ADD CONSTRAINT "warehouse_inbounds_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_inbounds" ADD CONSTRAINT "warehouse_inbounds_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "warehouse_contracts"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_inbounds" ADD CONSTRAINT "warehouse_inbounds_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_inbounds" ADD CONSTRAINT "warehouse_inbounds_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "warehouse_sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_inbound_lines" ADD CONSTRAINT "warehouse_inbound_lines_inbound_id_fkey" FOREIGN KEY ("inbound_id") REFERENCES "warehouse_inbounds"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_inbound_lines" ADD CONSTRAINT "warehouse_inbound_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "warehouse_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_orders" ADD CONSTRAINT "warehouse_orders_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_orders" ADD CONSTRAINT "warehouse_orders_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "warehouse_sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_orders" ADD CONSTRAINT "warehouse_orders_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_orders" ADD CONSTRAINT "warehouse_orders_pick_list_id_fkey" FOREIGN KEY ("pick_list_id") REFERENCES "warehouse_pick_lists"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_order_lines" ADD CONSTRAINT "warehouse_order_lines_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "warehouse_orders"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_order_lines" ADD CONSTRAINT "warehouse_order_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "warehouse_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_allocations" ADD CONSTRAINT "warehouse_allocations_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "warehouse_orders"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_allocations" ADD CONSTRAINT "warehouse_allocations_line_id_fkey" FOREIGN KEY ("line_id") REFERENCES "warehouse_order_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_allocations" ADD CONSTRAINT "warehouse_allocations_stock_id_fkey" FOREIGN KEY ("stock_id") REFERENCES "warehouse_stock"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_allocations" ADD CONSTRAINT "warehouse_allocations_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "warehouse_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_pick_lists" ADD CONSTRAINT "warehouse_pick_lists_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_parcels" ADD CONSTRAINT "warehouse_parcels_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "warehouse_orders"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_parcels" ADD CONSTRAINT "warehouse_parcels_dispatch_id_fkey" FOREIGN KEY ("dispatch_id") REFERENCES "warehouse_dispatches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_dispatches" ADD CONSTRAINT "warehouse_dispatches_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_count_tasks" ADD CONSTRAINT "warehouse_count_tasks_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_count_tasks" ADD CONSTRAINT "warehouse_count_tasks_bin_id_fkey" FOREIGN KEY ("bin_id") REFERENCES "warehouse_bins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_count_tasks" ADD CONSTRAINT "warehouse_count_tasks_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "warehouse_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- The last guard behind the code: a bin can never hold less than nothing, or promise more than it holds.
ALTER TABLE "warehouse_stock" ADD CONSTRAINT "warehouse_stock_amounts" CHECK ("quantity" >= 0 AND "reserved" >= 0 AND "reserved" <= "quantity");
ALTER TABLE "warehouse_movements" ADD CONSTRAINT "warehouse_movements_amount" CHECK ("quantity" > 0 AND ("from_bin_id" IS NOT NULL OR "to_bin_id" IS NOT NULL));
ALTER TABLE "warehouse_allocations" ADD CONSTRAINT "warehouse_allocations_amounts" CHECK ("picked" >= 0 AND "picked" <= "quantity" AND "returned" >= 0 AND "returned" <= "picked");
