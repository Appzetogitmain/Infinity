-- AlterTable
ALTER TABLE "warehouse_zones" ADD COLUMN     "access_hours" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "area_sqft" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "docks" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "height_ft" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'storage',
ADD COLUMN     "max_tenths" INTEGER,
ADD COLUMN     "min_tenths" INTEGER,
ADD COLUMN     "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "rules" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "sensor_key_hash" TEXT,
ADD COLUMN     "sensor_since" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "warehouse_sellers" ADD COLUMN     "low_stock_told_on" DATE,
ADD COLUMN     "return_rule" TEXT NOT NULL DEFAULT 'send_back';

-- AlterTable
ALTER TABLE "warehouse_contracts" ADD COLUMN     "entry_report" JSONB,
ADD COLUMN     "exit_report" JSONB,
ADD COLUMN     "is_visit_set" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "people" JSONB,
ADD COLUMN     "visit_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "warehouse_products" ADD COLUMN     "is_hygiene" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "max_tenths" INTEGER,
ADD COLUMN     "safety_stock" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "warehouse_orders" ADD COLUMN     "can_split" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "contract_id" UUID,
ADD COLUMN     "split_from" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "warehouse_invoices" (
    "id" UUID NOT NULL,
    "contract_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "first_day" DATE NOT NULL,
    "last_day" DATE NOT NULL,
    "place_days" INTEGER NOT NULL,
    "units_received" INTEGER NOT NULL,
    "orders" INTEGER NOT NULL,
    "extra_items" INTEGER NOT NULL,
    "storage_paise" INTEGER NOT NULL,
    "handling_paise" INTEGER NOT NULL,
    "orders_paise" INTEGER NOT NULL,
    "items_paise" INTEGER NOT NULL,
    "packed_units" INTEGER NOT NULL DEFAULT 0,
    "packing_paise" INTEGER NOT NULL DEFAULT 0,
    "total_paise" INTEGER NOT NULL,
    "paid_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_returns" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "seller_id" UUID,
    "order_id" UUID,
    "product_id" UUID,
    "batch_id" UUID,
    "bin_id" UUID,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "grade" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "decision" TEXT NOT NULL DEFAULT '',
    "result" TEXT NOT NULL DEFAULT '',
    "done_at" TIMESTAMPTZ(3),
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_counts" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'counting',
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "warehouse_counts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_count_lines" (
    "id" UUID NOT NULL,
    "count_id" UUID NOT NULL,
    "bin_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "state" TEXT NOT NULL,
    "expected" INTEGER NOT NULL,
    "counted" INTEGER,
    "counted_by" UUID,
    "recounted" INTEGER,
    "recounted_by" UUID,
    "is_corrected" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_count_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_people" (
    "id" UUID NOT NULL,
    "seller_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_people_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_loads" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "to_warehouse_id" UUID,
    "seller_id" UUID NOT NULL,
    "person_id" UUID,
    "status" TEXT NOT NULL DEFAULT 'requested',
    "vehicle" TEXT NOT NULL DEFAULT '',
    "driver" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "max_grams" INTEGER NOT NULL DEFAULT 0,
    "seal" TEXT NOT NULL DEFAULT '',
    "seal_note" TEXT NOT NULL DEFAULT '',
    "grams" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "left_at" TIMESTAMPTZ(3),
    "arrived_at" TIMESTAMPTZ(3),
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "warehouse_loads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_load_lines" (
    "id" UUID NOT NULL,
    "load_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "batch_id" UUID,
    "is_plan" BOOLEAN NOT NULL,
    "planned" INTEGER NOT NULL DEFAULT 0,
    "loaded" INTEGER NOT NULL DEFAULT 0,
    "received" INTEGER NOT NULL DEFAULT 0,
    "refused" INTEGER NOT NULL DEFAULT 0,
    "lost" INTEGER NOT NULL DEFAULT 0,
    "returned" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_load_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_jobs" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "seller_id" UUID NOT NULL,
    "contract_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "batch_id" UUID,
    "quantity" INTEGER NOT NULL,
    "made" INTEGER NOT NULL DEFAULT 0,
    "damaged" INTEGER NOT NULL DEFAULT 0,
    "instruction" TEXT NOT NULL,
    "label_text" TEXT NOT NULL DEFAULT '',
    "sample_photo" TEXT NOT NULL DEFAULT '',
    "price_paise" INTEGER NOT NULL DEFAULT 0,
    "answer_note" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'requested',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_job_parts" (
    "id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_job_parts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_job_work" (
    "id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "made" INTEGER NOT NULL,
    "damaged" INTEGER NOT NULL,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_job_work_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_readings" (
    "id" UUID NOT NULL,
    "zone_id" UUID NOT NULL,
    "tenths" INTEGER NOT NULL,
    "actor_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_readings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_alarms" (
    "id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "zone_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "tenths" INTEGER,
    "batch_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "accepted_by" UUID,
    "accepted_at" TIMESTAMPTZ(3),
    "action" TEXT NOT NULL DEFAULT '',
    "is_safe" BOOLEAN NOT NULL DEFAULT false,
    "closed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_alarms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_shelves" (
    "id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "bin_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "refill_at" INTEGER NOT NULL,
    "refill_to" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_shelves_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_invoices_code_key" ON "warehouse_invoices"("code");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_invoices_contract_id_first_day_key" ON "warehouse_invoices"("contract_id", "first_day");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_returns_code_key" ON "warehouse_returns"("code");

-- CreateIndex
CREATE INDEX "warehouse_returns_warehouse_id_created_at_idx" ON "warehouse_returns"("warehouse_id", "created_at");

-- CreateIndex
CREATE INDEX "warehouse_returns_seller_id_created_at_idx" ON "warehouse_returns"("seller_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_counts_code_key" ON "warehouse_counts"("code");

-- CreateIndex
CREATE INDEX "warehouse_counts_warehouse_id_closed_at_idx" ON "warehouse_counts"("warehouse_id", "closed_at");

-- CreateIndex
CREATE INDEX "warehouse_count_lines_bin_id_idx" ON "warehouse_count_lines"("bin_id");

-- CreateIndex
CREATE INDEX "warehouse_count_lines_product_id_idx" ON "warehouse_count_lines"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_count_lines_count_id_bin_id_batch_id_state_key" ON "warehouse_count_lines"("count_id", "bin_id", "batch_id", "state");

-- CreateIndex
CREATE INDEX "warehouse_people_seller_id_idx" ON "warehouse_people"("seller_id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_loads_code_key" ON "warehouse_loads"("code");

-- CreateIndex
CREATE INDEX "warehouse_loads_warehouse_id_created_at_idx" ON "warehouse_loads"("warehouse_id", "created_at");

-- CreateIndex
CREATE INDEX "warehouse_loads_to_warehouse_id_created_at_idx" ON "warehouse_loads"("to_warehouse_id", "created_at");

-- CreateIndex
CREATE INDEX "warehouse_loads_seller_id_created_at_idx" ON "warehouse_loads"("seller_id", "created_at");

-- CreateIndex
CREATE INDEX "warehouse_load_lines_product_id_idx" ON "warehouse_load_lines"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_load_lines_load_id_batch_id_is_plan_key" ON "warehouse_load_lines"("load_id", "batch_id", "is_plan");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_jobs_code_key" ON "warehouse_jobs"("code");

-- CreateIndex
CREATE INDEX "warehouse_jobs_warehouse_id_created_at_idx" ON "warehouse_jobs"("warehouse_id", "created_at");

-- CreateIndex
CREATE INDEX "warehouse_jobs_seller_id_created_at_idx" ON "warehouse_jobs"("seller_id", "created_at");

-- CreateIndex
CREATE INDEX "warehouse_jobs_contract_id_idx" ON "warehouse_jobs"("contract_id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_job_parts_job_id_product_id_key" ON "warehouse_job_parts"("job_id", "product_id");

-- CreateIndex
CREATE INDEX "warehouse_job_work_job_id_created_at_idx" ON "warehouse_job_work"("job_id", "created_at");

-- CreateIndex
CREATE INDEX "warehouse_readings_zone_id_created_at_idx" ON "warehouse_readings"("zone_id", "created_at");

-- CreateIndex
CREATE INDEX "warehouse_alarms_warehouse_id_closed_at_idx" ON "warehouse_alarms"("warehouse_id", "closed_at");

-- CreateIndex
CREATE INDEX "warehouse_alarms_zone_id_created_at_idx" ON "warehouse_alarms"("zone_id", "created_at");

-- CreateIndex
CREATE INDEX "warehouse_shelves_warehouse_id_idx" ON "warehouse_shelves"("warehouse_id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_shelves_bin_id_product_id_key" ON "warehouse_shelves"("bin_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_zones_sensor_key_hash_key" ON "warehouse_zones"("sensor_key_hash");

-- CreateIndex
CREATE INDEX "warehouse_orders_contract_id_idx" ON "warehouse_orders"("contract_id");

-- AddForeignKey
ALTER TABLE "warehouse_invoices" ADD CONSTRAINT "warehouse_invoices_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "warehouse_contracts"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_orders" ADD CONSTRAINT "warehouse_orders_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "warehouse_contracts"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_returns" ADD CONSTRAINT "warehouse_returns_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_returns" ADD CONSTRAINT "warehouse_returns_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "warehouse_sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_returns" ADD CONSTRAINT "warehouse_returns_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "warehouse_orders"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_returns" ADD CONSTRAINT "warehouse_returns_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "warehouse_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_returns" ADD CONSTRAINT "warehouse_returns_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "warehouse_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_returns" ADD CONSTRAINT "warehouse_returns_bin_id_fkey" FOREIGN KEY ("bin_id") REFERENCES "warehouse_bins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_counts" ADD CONSTRAINT "warehouse_counts_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_count_lines" ADD CONSTRAINT "warehouse_count_lines_count_id_fkey" FOREIGN KEY ("count_id") REFERENCES "warehouse_counts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_count_lines" ADD CONSTRAINT "warehouse_count_lines_bin_id_fkey" FOREIGN KEY ("bin_id") REFERENCES "warehouse_bins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_count_lines" ADD CONSTRAINT "warehouse_count_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "warehouse_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_count_lines" ADD CONSTRAINT "warehouse_count_lines_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "warehouse_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_people" ADD CONSTRAINT "warehouse_people_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "warehouse_sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_loads" ADD CONSTRAINT "warehouse_loads_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_loads" ADD CONSTRAINT "warehouse_loads_to_warehouse_id_fkey" FOREIGN KEY ("to_warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_loads" ADD CONSTRAINT "warehouse_loads_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "warehouse_sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_loads" ADD CONSTRAINT "warehouse_loads_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "warehouse_people"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_load_lines" ADD CONSTRAINT "warehouse_load_lines_load_id_fkey" FOREIGN KEY ("load_id") REFERENCES "warehouse_loads"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_load_lines" ADD CONSTRAINT "warehouse_load_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "warehouse_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_load_lines" ADD CONSTRAINT "warehouse_load_lines_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "warehouse_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_jobs" ADD CONSTRAINT "warehouse_jobs_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_jobs" ADD CONSTRAINT "warehouse_jobs_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "warehouse_sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_jobs" ADD CONSTRAINT "warehouse_jobs_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "warehouse_contracts"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_jobs" ADD CONSTRAINT "warehouse_jobs_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "warehouse_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_jobs" ADD CONSTRAINT "warehouse_jobs_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "warehouse_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_job_parts" ADD CONSTRAINT "warehouse_job_parts_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "warehouse_jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_job_parts" ADD CONSTRAINT "warehouse_job_parts_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "warehouse_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_job_work" ADD CONSTRAINT "warehouse_job_work_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "warehouse_jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_readings" ADD CONSTRAINT "warehouse_readings_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "warehouse_zones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_alarms" ADD CONSTRAINT "warehouse_alarms_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_alarms" ADD CONSTRAINT "warehouse_alarms_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "warehouse_zones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_shelves" ADD CONSTRAINT "warehouse_shelves_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_shelves" ADD CONSTRAINT "warehouse_shelves_bin_id_fkey" FOREIGN KEY ("bin_id") REFERENCES "warehouse_bins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_shelves" ADD CONSTRAINT "warehouse_shelves_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "warehouse_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

