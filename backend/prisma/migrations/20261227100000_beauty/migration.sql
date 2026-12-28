-- CreateTable
CREATE TABLE "beauty_salons" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "owner_name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "address_line" TEXT NOT NULL,
    "area" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "pincode" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "gst_number" TEXT NOT NULL DEFAULT '',
    "serves" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "hours" JSONB NOT NULL,
    "exceptions" JSONB NOT NULL DEFAULT '[]',
    "auto_confirm" BOOLEAN NOT NULL DEFAULT true,
    "is_accepting_bookings" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "rejection_reason" TEXT NOT NULL DEFAULT '',
    "commission_bps" INTEGER,
    "rating_sum" INTEGER NOT NULL DEFAULT 0,
    "rating_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "beauty_salons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "beauty_chairs" (
    "id" UUID NOT NULL,
    "salon_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "beauty_chairs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "beauty_staff" (
    "id" UUID NOT NULL,
    "salon_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "photo" TEXT NOT NULL DEFAULT '',
    "gender" TEXT NOT NULL,
    "level" TEXT NOT NULL DEFAULT 'junior',
    "about" TEXT NOT NULL DEFAULT '',
    "service_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "hours" JSONB,
    "exceptions" JSONB NOT NULL DEFAULT '[]',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "beauty_staff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "beauty_services" (
    "id" UUID NOT NULL,
    "salon_id" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "image" TEXT NOT NULL DEFAULT '',
    "for_whom" TEXT NOT NULL DEFAULT 'all',
    "options" JSONB NOT NULL,
    "addons" JSONB NOT NULL DEFAULT '[]',
    "level_extra_paise" JSONB NOT NULL DEFAULT '{}',
    "gap_minutes" INTEGER NOT NULL DEFAULT 0,
    "finish_minutes" INTEGER NOT NULL DEFAULT 0,
    "is_gap_free" BOOLEAN NOT NULL DEFAULT false,
    "cleanup_minutes" INTEGER NOT NULL DEFAULT 0,
    "needs_patch_test" BOOLEAN NOT NULL DEFAULT false,
    "safety_check" TEXT NOT NULL DEFAULT 'none',
    "products" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "repair_days" INTEGER NOT NULL DEFAULT 0,
    "combo_of" UUID[] DEFAULT ARRAY[]::UUID[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "beauty_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "beauty_appointments" (
    "order_id" UUID NOT NULL,
    "salon_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "is_walk_in" BOOLEAN NOT NULL DEFAULT false,
    "walk_in_name" TEXT NOT NULL DEFAULT '',
    "walk_in_phone" TEXT NOT NULL DEFAULT '',
    "start_at" TIMESTAMPTZ(3) NOT NULL,
    "end_at" TIMESTAMPTZ(3) NOT NULL,
    "pay_by" TEXT NOT NULL,
    "paid_paise" INTEGER NOT NULL DEFAULT 0,
    "collected_paise" INTEGER NOT NULL DEFAULT 0,
    "collected_by" TEXT NOT NULL DEFAULT '',
    "refund_paise" INTEGER NOT NULL DEFAULT 0,
    "commission_paise" INTEGER NOT NULL DEFAULT 0,
    "free_cancel_hours" INTEGER NOT NULL,
    "late_fee_bps" INTEGER NOT NULL,
    "answer_by" TIMESTAMPTZ(3),
    "moved_by" TEXT NOT NULL DEFAULT '',
    "health" JSONB NOT NULL DEFAULT '{}',
    "note" TEXT NOT NULL DEFAULT '',
    "is_for_child" BOOLEAN NOT NULL DEFAULT false,
    "may_keep_notes" BOOLEAN NOT NULL DEFAULT false,
    "reason" TEXT NOT NULL DEFAULT '',
    "suggested_next_date" DATE,
    "repair_of_item_id" UUID,
    "completed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "beauty_appointments_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "beauty_appointment_items" (
    "id" UUID NOT NULL,
    "appointment_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "chair_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "option_id" TEXT NOT NULL,
    "option" TEXT NOT NULL,
    "addon_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "addons" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "price_paise" INTEGER NOT NULL,
    "work" JSONB NOT NULL,
    "start_at" TIMESTAMPTZ(3) NOT NULL,
    "end_at" TIMESTAMPTZ(3) NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'planned',
    "replaces_id" UUID,
    "needs_patch_test" BOOLEAN NOT NULL DEFAULT false,
    "patch_result" TEXT NOT NULL DEFAULT '',
    "patch_note" TEXT NOT NULL DEFAULT '',
    "safety_check" TEXT NOT NULL DEFAULT 'none',
    "checked_at" TIMESTAMPTZ(3),
    "used_products" JSONB NOT NULL DEFAULT '[]',
    "record" TEXT NOT NULL DEFAULT '',
    "aftercare" TEXT NOT NULL DEFAULT '',
    "repair_until" TIMESTAMPTZ(3),
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "beauty_appointment_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "beauty_client_notes" (
    "salon_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "allergies" TEXT NOT NULL DEFAULT '',
    "formula" TEXT NOT NULL DEFAULT '',
    "style" TEXT NOT NULL DEFAULT '',
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "beauty_client_notes_pkey" PRIMARY KEY ("salon_id","customer_id")
);

-- CreateTable
CREATE TABLE "beauty_reviews" (
    "id" UUID NOT NULL,
    "appointment_id" UUID NOT NULL,
    "salon_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "beauty_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "beauty_favorites" (
    "customer_id" UUID NOT NULL,
    "salon_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "beauty_favorites_pkey" PRIMARY KEY ("customer_id","salon_id")
);

-- CreateTable
CREATE TABLE "beauty_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "beauty_settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "booked_times" (
    "id" UUID NOT NULL,
    "module" TEXT NOT NULL,
    "resource_id" UUID NOT NULL,
    "order_id" UUID,
    "start_at" TIMESTAMPTZ(3) NOT NULL,
    "end_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booked_times_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "beauty_salons_owner_id_idx" ON "beauty_salons"("owner_id");

-- CreateIndex
CREATE INDEX "beauty_salons_status_latitude_idx" ON "beauty_salons"("status", "latitude");

-- CreateIndex
CREATE UNIQUE INDEX "beauty_chairs_salon_id_name_key" ON "beauty_chairs"("salon_id", "name");

-- CreateIndex
CREATE INDEX "beauty_staff_salon_id_idx" ON "beauty_staff"("salon_id");

-- CreateIndex
CREATE INDEX "beauty_services_salon_id_category_idx" ON "beauty_services"("salon_id", "category");

-- CreateIndex
CREATE UNIQUE INDEX "beauty_appointments_number_key" ON "beauty_appointments"("number");

-- CreateIndex
CREATE UNIQUE INDEX "beauty_appointments_repair_of_item_id_key" ON "beauty_appointments"("repair_of_item_id");

-- CreateIndex
CREATE INDEX "beauty_appointments_salon_id_start_at_idx" ON "beauty_appointments"("salon_id", "start_at");

-- CreateIndex
CREATE INDEX "beauty_appointments_answer_by_idx" ON "beauty_appointments"("answer_by");

-- CreateIndex
CREATE INDEX "beauty_appointment_items_appointment_id_sort_order_idx" ON "beauty_appointment_items"("appointment_id", "sort_order");

-- CreateIndex
CREATE INDEX "beauty_appointment_items_staff_id_start_at_idx" ON "beauty_appointment_items"("staff_id", "start_at");

-- CreateIndex
CREATE UNIQUE INDEX "beauty_reviews_appointment_id_key" ON "beauty_reviews"("appointment_id");

-- CreateIndex
CREATE INDEX "beauty_reviews_salon_id_created_at_idx" ON "beauty_reviews"("salon_id", "created_at");

-- CreateIndex
CREATE INDEX "booked_times_resource_id_start_at_idx" ON "booked_times"("resource_id", "start_at");

-- CreateIndex
CREATE INDEX "booked_times_order_id_idx" ON "booked_times"("order_id");

-- AddForeignKey
ALTER TABLE "beauty_chairs" ADD CONSTRAINT "beauty_chairs_salon_id_fkey" FOREIGN KEY ("salon_id") REFERENCES "beauty_salons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beauty_staff" ADD CONSTRAINT "beauty_staff_salon_id_fkey" FOREIGN KEY ("salon_id") REFERENCES "beauty_salons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beauty_services" ADD CONSTRAINT "beauty_services_salon_id_fkey" FOREIGN KEY ("salon_id") REFERENCES "beauty_salons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beauty_appointments" ADD CONSTRAINT "beauty_appointments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beauty_appointments" ADD CONSTRAINT "beauty_appointments_salon_id_fkey" FOREIGN KEY ("salon_id") REFERENCES "beauty_salons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beauty_appointment_items" ADD CONSTRAINT "beauty_appointment_items_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "beauty_appointments"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beauty_appointment_items" ADD CONSTRAINT "beauty_appointment_items_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "beauty_services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beauty_appointment_items" ADD CONSTRAINT "beauty_appointment_items_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "beauty_staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beauty_appointment_items" ADD CONSTRAINT "beauty_appointment_items_chair_id_fkey" FOREIGN KEY ("chair_id") REFERENCES "beauty_chairs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beauty_client_notes" ADD CONSTRAINT "beauty_client_notes_salon_id_fkey" FOREIGN KEY ("salon_id") REFERENCES "beauty_salons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beauty_reviews" ADD CONSTRAINT "beauty_reviews_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "beauty_appointments"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beauty_reviews" ADD CONSTRAINT "beauty_reviews_salon_id_fkey" FOREIGN KEY ("salon_id") REFERENCES "beauty_salons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beauty_favorites" ADD CONSTRAINT "beauty_favorites_salon_id_fkey" FOREIGN KEY ("salon_id") REFERENCES "beauty_salons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
