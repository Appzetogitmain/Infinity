-- CreateTable
CREATE TABLE "pet_profiles" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "species" TEXT NOT NULL,
    "breed" TEXT NOT NULL DEFAULT '',
    "sex" TEXT NOT NULL DEFAULT 'unknown',
    "birth_date" DATE,
    "weight_grams" INTEGER,
    "size" TEXT NOT NULL,
    "coat" TEXT NOT NULL DEFAULT 'short',
    "temperament" TEXT NOT NULL,
    "behaviour_note" TEXT NOT NULL DEFAULT '',
    "microchip" TEXT NOT NULL DEFAULT '',
    "photo" TEXT NOT NULL DEFAULT '',
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_health_records" (
    "id" UUID NOT NULL,
    "pet_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "batch" TEXT NOT NULL DEFAULT '',
    "happened_on" DATE,
    "valid_until" DATE,
    "file_path" TEXT NOT NULL DEFAULT '',
    "file_name" TEXT NOT NULL DEFAULT '',
    "provider_id" UUID,
    "order_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_health_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_consents" (
    "pet_id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_consents_pkey" PRIMARY KEY ("pet_id","provider_id")
);

-- CreateTable
CREATE TABLE "pet_providers" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "works" TEXT[],
    "name" TEXT NOT NULL,
    "about" TEXT NOT NULL DEFAULT '',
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
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "species" TEXT[],
    "concerns" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "languages" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "vet_name" TEXT NOT NULL DEFAULT '',
    "registration_number" TEXT NOT NULL DEFAULT '',
    "registration_until" DATE,
    "home_radius_km" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "home_fee_paise" INTEGER NOT NULL DEFAULT 0,
    "visit_fee_paise" INTEGER NOT NULL DEFAULT 0,
    "emergency_phone" TEXT NOT NULL DEFAULT '',
    "capacity" INTEGER NOT NULL DEFAULT 1,
    "closed_days" DATE[] DEFAULT ARRAY[]::DATE[],
    "commission_bps" INTEGER NOT NULL DEFAULT 0,
    "rating_sum" INTEGER NOT NULL DEFAULT 0,
    "rating_count" INTEGER NOT NULL DEFAULT 0,
    "is_accepting" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "approval_status" TEXT NOT NULL DEFAULT 'pending',
    "rejection_reason" TEXT NOT NULL DEFAULT '',
    "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_providers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_provider_documents" (
    "id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "file_path" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "uploaded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_provider_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_services" (
    "id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "service_type" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "about" TEXT NOT NULL DEFAULT '',
    "places" TEXT[],
    "is_add_on" BOOLEAN NOT NULL DEFAULT false,
    "needs_vaccination" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_service_prices" (
    "service_id" UUID NOT NULL,
    "species" TEXT NOT NULL,
    "size" TEXT NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "minutes" INTEGER NOT NULL,

    CONSTRAINT "pet_service_prices_pkey" PRIMARY KEY ("service_id","species","size")
);

-- CreateTable
CREATE TABLE "pet_provider_hours" (
    "id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "weekday" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "opens_at" TEXT NOT NULL,
    "closes_at" TEXT NOT NULL,

    CONSTRAINT "pet_provider_hours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_bookings" (
    "order_id" UUID NOT NULL,
    "pet_id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "customer_name" TEXT NOT NULL,
    "customer_phone" TEXT NOT NULL,
    "place" TEXT NOT NULL,
    "address" JSONB,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '',
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "reply_by" TIMESTAMPTZ(3) NOT NULL,
    "commission_bps" INTEGER NOT NULL,
    "visit_fee_paise" INTEGER NOT NULL,
    "payment_status" TEXT NOT NULL DEFAULT 'due',
    "paid_online_paise" INTEGER NOT NULL DEFAULT 0,
    "paid_cash_paise" INTEGER NOT NULL DEFAULT 0,
    "refund_paise" INTEGER NOT NULL DEFAULT 0,
    "cancel_reason" TEXT NOT NULL DEFAULT '',
    "checked_in_at" TIMESTAMPTZ(3),
    "is_vaccination_checked" BOOLEAN NOT NULL DEFAULT false,
    "skin_check" TEXT NOT NULL DEFAULT '',
    "before_photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "refusal_reason" TEXT NOT NULL DEFAULT '',
    "completed_at" TIMESTAMPTZ(3),
    "visit_note" TEXT NOT NULL DEFAULT '',
    "prescription" TEXT NOT NULL DEFAULT '',
    "after_photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "next_visit_on" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_bookings_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "pet_bill_lines" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'approved',
    "answered_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_bill_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_walks" (
    "order_id" UUID NOT NULL,
    "provider_id" UUID,
    "passed_by" UUID[] DEFAULT ARRAY[]::UUID[],
    "customer_name" TEXT NOT NULL,
    "customer_phone" TEXT NOT NULL,
    "minutes" INTEGER NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "address" JSONB NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "handling_note" TEXT NOT NULL DEFAULT '',
    "allows_group" BOOLEAN NOT NULL DEFAULT false,
    "search_until" TIMESTAMPTZ(3) NOT NULL,
    "start_code" TEXT NOT NULL,
    "start_code_attempts" INTEGER NOT NULL DEFAULT 0,
    "return_code" TEXT NOT NULL,
    "return_code_attempts" INTEGER NOT NULL DEFAULT 0,
    "received_at" TIMESTAMPTZ(3),
    "started_at" TIMESTAMPTZ(3),
    "returned_at" TIMESTAMPTZ(3),
    "start_photo" TEXT NOT NULL DEFAULT '',
    "return_photo" TEXT NOT NULL DEFAULT '',
    "return_note" TEXT NOT NULL DEFAULT '',
    "meters" INTEGER NOT NULL DEFAULT 0,
    "commission_bps" INTEGER NOT NULL DEFAULT 0,
    "visit_fee_paise" INTEGER NOT NULL,
    "payment_status" TEXT NOT NULL DEFAULT 'due',
    "paid_online_paise" INTEGER NOT NULL DEFAULT 0,
    "paid_cash_paise" INTEGER NOT NULL DEFAULT 0,
    "refund_paise" INTEGER NOT NULL DEFAULT 0,
    "cancel_reason" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_walks_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "pet_walk_pets" (
    "order_id" UUID NOT NULL,
    "pet_id" UUID NOT NULL,

    CONSTRAINT "pet_walk_pets_pkey" PRIMARY KEY ("order_id","pet_id")
);

-- CreateTable
CREATE TABLE "pet_walk_points" (
    "order_id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "pet_walk_points_pkey" PRIMARY KEY ("order_id","at")
);

-- CreateTable
CREATE TABLE "pet_walk_events" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_walk_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_incidents" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "provider_id" UUID,
    "account_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "status" TEXT NOT NULL DEFAULT 'open',
    "resolution" TEXT NOT NULL DEFAULT '',
    "handled_by" UUID,
    "closed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_incidents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_reviews" (
    "order_id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "customer_name" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT NOT NULL DEFAULT '',
    "is_hidden" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_reviews_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "pet_payouts" (
    "id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "reference" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "paid_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_payouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_settings_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "pet_profiles_owner_id_idx" ON "pet_profiles"("owner_id");

-- CreateIndex
CREATE INDEX "pet_health_records_pet_id_kind_idx" ON "pet_health_records"("pet_id", "kind");

-- CreateIndex
CREATE INDEX "pet_health_records_kind_valid_until_idx" ON "pet_health_records"("kind", "valid_until");

-- CreateIndex
CREATE INDEX "pet_consents_provider_id_idx" ON "pet_consents"("provider_id");

-- CreateIndex
CREATE INDEX "pet_providers_owner_id_idx" ON "pet_providers"("owner_id");

-- CreateIndex
CREATE INDEX "pet_providers_is_active_idx" ON "pet_providers"("is_active");

-- CreateIndex
CREATE INDEX "pet_providers_approval_status_idx" ON "pet_providers"("approval_status");

-- CreateIndex
CREATE UNIQUE INDEX "pet_provider_documents_provider_id_kind_key" ON "pet_provider_documents"("provider_id", "kind");

-- CreateIndex
CREATE INDEX "pet_services_provider_id_idx" ON "pet_services"("provider_id");

-- CreateIndex
CREATE INDEX "pet_provider_hours_provider_id_weekday_idx" ON "pet_provider_hours"("provider_id", "weekday");

-- CreateIndex
CREATE INDEX "pet_bookings_provider_id_starts_at_idx" ON "pet_bookings"("provider_id", "starts_at");

-- CreateIndex
CREATE INDEX "pet_bookings_pet_id_idx" ON "pet_bookings"("pet_id");

-- CreateIndex
CREATE INDEX "pet_bookings_service_id_idx" ON "pet_bookings"("service_id");

-- CreateIndex
CREATE INDEX "pet_bill_lines_order_id_idx" ON "pet_bill_lines"("order_id");

-- CreateIndex
CREATE INDEX "pet_walks_provider_id_starts_at_idx" ON "pet_walks"("provider_id", "starts_at");

-- CreateIndex
CREATE INDEX "pet_walks_search_until_idx" ON "pet_walks"("search_until");

-- CreateIndex
CREATE INDEX "pet_walk_pets_pet_id_idx" ON "pet_walk_pets"("pet_id");

-- CreateIndex
CREATE INDEX "pet_walk_points_at_idx" ON "pet_walk_points"("at");

-- CreateIndex
CREATE INDEX "pet_walk_events_order_id_at_idx" ON "pet_walk_events"("order_id", "at");

-- CreateIndex
CREATE INDEX "pet_incidents_status_created_at_idx" ON "pet_incidents"("status", "created_at");

-- CreateIndex
CREATE INDEX "pet_incidents_order_id_idx" ON "pet_incidents"("order_id");

-- CreateIndex
CREATE INDEX "pet_incidents_provider_id_idx" ON "pet_incidents"("provider_id");

-- CreateIndex
CREATE INDEX "pet_reviews_provider_id_created_at_idx" ON "pet_reviews"("provider_id", "created_at");

-- CreateIndex
CREATE INDEX "pet_payouts_provider_id_created_at_idx" ON "pet_payouts"("provider_id", "created_at");

-- AddForeignKey
ALTER TABLE "pet_health_records" ADD CONSTRAINT "pet_health_records_pet_id_fkey" FOREIGN KEY ("pet_id") REFERENCES "pet_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_health_records" ADD CONSTRAINT "pet_health_records_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_consents" ADD CONSTRAINT "pet_consents_pet_id_fkey" FOREIGN KEY ("pet_id") REFERENCES "pet_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_consents" ADD CONSTRAINT "pet_consents_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_provider_documents" ADD CONSTRAINT "pet_provider_documents_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_services" ADD CONSTRAINT "pet_services_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_service_prices" ADD CONSTRAINT "pet_service_prices_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "pet_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_provider_hours" ADD CONSTRAINT "pet_provider_hours_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_bookings" ADD CONSTRAINT "pet_bookings_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_bookings" ADD CONSTRAINT "pet_bookings_pet_id_fkey" FOREIGN KEY ("pet_id") REFERENCES "pet_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_bookings" ADD CONSTRAINT "pet_bookings_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_bookings" ADD CONSTRAINT "pet_bookings_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "pet_services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_bill_lines" ADD CONSTRAINT "pet_bill_lines_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pet_bookings"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_walks" ADD CONSTRAINT "pet_walks_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_walks" ADD CONSTRAINT "pet_walks_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_walk_pets" ADD CONSTRAINT "pet_walk_pets_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pet_walks"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_walk_pets" ADD CONSTRAINT "pet_walk_pets_pet_id_fkey" FOREIGN KEY ("pet_id") REFERENCES "pet_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_walk_points" ADD CONSTRAINT "pet_walk_points_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pet_walks"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_walk_events" ADD CONSTRAINT "pet_walk_events_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pet_walks"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_reviews" ADD CONSTRAINT "pet_reviews_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_payouts" ADD CONSTRAINT "pet_payouts_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

