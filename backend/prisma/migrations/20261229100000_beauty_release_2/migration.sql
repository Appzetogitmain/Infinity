-- AlterTable
ALTER TABLE "beauty_salons" ADD COLUMN     "clinic" JSONB,
ADD COLUMN     "clinic_reason" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "clinic_status" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "clinic_until" DATE,
ADD COLUMN     "home_radius_km" INTEGER NOT NULL DEFAULT 5,
ADD COLUMN     "offers_home" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "travel_minutes" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "travel_paise" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "beauty_staff" ADD COLUMN     "qualification" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "beauty_services" ADD COLUMN     "advance_bps" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "free_cancel_days" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "is_at_home" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "beauty_appointments" ADD COLUMN     "address" JSONB,
ADD COLUMN     "advance_paise" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "place" TEXT NOT NULL DEFAULT 'salon',
ADD COLUMN     "plan_paise" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "travel_minutes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "travel_paise" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "beauty_appointment_items" ADD COLUMN     "session_id" UUID,
ALTER COLUMN "chair_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "beauty_plans" (
    "id" UUID NOT NULL,
    "salon_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "image" TEXT NOT NULL DEFAULT '',
    "price_paise" INTEGER NOT NULL,
    "valid_days" INTEGER NOT NULL,
    "discount_bps" INTEGER NOT NULL DEFAULT 0,
    "sessions" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "beauty_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "beauty_products" (
    "id" UUID NOT NULL,
    "salon_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "brand" TEXT NOT NULL DEFAULT '',
    "size" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "image" TEXT NOT NULL DEFAULT '',
    "price_paise" INTEGER NOT NULL,
    "stock" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "beauty_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "beauty_courses" (
    "id" UUID NOT NULL,
    "salon_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "image" TEXT NOT NULL DEFAULT '',
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "timing" TEXT NOT NULL DEFAULT '',
    "certificate" TEXT NOT NULL DEFAULT '',
    "seats" INTEGER NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "free_cancel_days" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "beauty_courses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "beauty_sales" (
    "order_id" UUID NOT NULL,
    "salon_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "item_id" UUID,
    "lines" JSONB NOT NULL,
    "pay_by" TEXT NOT NULL,
    "paid_paise" INTEGER NOT NULL DEFAULT 0,
    "collected_paise" INTEGER NOT NULL DEFAULT 0,
    "collected_by" TEXT NOT NULL DEFAULT '',
    "refund_paise" INTEGER NOT NULL DEFAULT 0,
    "commission_paise" INTEGER NOT NULL DEFAULT 0,
    "valid_days" INTEGER NOT NULL DEFAULT 0,
    "discount_bps" INTEGER NOT NULL DEFAULT 0,
    "free_cancel_until" TIMESTAMPTZ(3),
    "starts_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3),
    "answer_by" TIMESTAMPTZ(3),
    "reason" TEXT NOT NULL DEFAULT '',
    "completed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "beauty_sales_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "beauty_sessions" (
    "id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "option_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "option" TEXT NOT NULL,
    "value_paise" INTEGER NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'free',

    CONSTRAINT "beauty_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "beauty_plans_salon_id_idx" ON "beauty_plans"("salon_id");

-- CreateIndex
CREATE INDEX "beauty_products_salon_id_idx" ON "beauty_products"("salon_id");

-- CreateIndex
CREATE INDEX "beauty_courses_salon_id_idx" ON "beauty_courses"("salon_id");

-- CreateIndex
CREATE UNIQUE INDEX "beauty_sales_number_key" ON "beauty_sales"("number");

-- CreateIndex
CREATE INDEX "beauty_sales_salon_id_created_at_idx" ON "beauty_sales"("salon_id", "created_at");

-- CreateIndex
CREATE INDEX "beauty_sales_kind_item_id_idx" ON "beauty_sales"("kind", "item_id");

-- CreateIndex
CREATE INDEX "beauty_sales_answer_by_idx" ON "beauty_sales"("answer_by");

-- CreateIndex
CREATE INDEX "beauty_sales_expires_at_idx" ON "beauty_sales"("expires_at");

-- CreateIndex
CREATE INDEX "beauty_sessions_sale_id_state_idx" ON "beauty_sessions"("sale_id", "state");

-- AddForeignKey
ALTER TABLE "beauty_plans" ADD CONSTRAINT "beauty_plans_salon_id_fkey" FOREIGN KEY ("salon_id") REFERENCES "beauty_salons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beauty_products" ADD CONSTRAINT "beauty_products_salon_id_fkey" FOREIGN KEY ("salon_id") REFERENCES "beauty_salons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beauty_courses" ADD CONSTRAINT "beauty_courses_salon_id_fkey" FOREIGN KEY ("salon_id") REFERENCES "beauty_salons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beauty_sales" ADD CONSTRAINT "beauty_sales_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beauty_sales" ADD CONSTRAINT "beauty_sales_salon_id_fkey" FOREIGN KEY ("salon_id") REFERENCES "beauty_salons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beauty_sessions" ADD CONSTRAINT "beauty_sessions_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "beauty_sales"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

