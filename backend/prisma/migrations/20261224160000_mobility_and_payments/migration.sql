-- AlterTable
ALTER TABLE "drivers" ADD COLUMN     "insurance_until" DATE,
ADD COLUMN     "licence_number" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "licence_until" DATE,
ADD COLUMN     "services" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "vehicle_model" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "taxi_cities" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "taxi_cities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taxi_zones" (
    "id" UUID NOT NULL,
    "city_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "polygon" JSONB NOT NULL,
    "is_surge_on" BOOLEAN NOT NULL DEFAULT false,
    "max_outstation_km" INTEGER,
    "is_airport" BOOLEAN NOT NULL DEFAULT false,
    "airport_fee_paise" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "taxi_zones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taxi_vehicle_types" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "services" TEXT[],
    "driver_vehicles" TEXT[],
    "seats" INTEGER NOT NULL DEFAULT 1,
    "image_url" TEXT NOT NULL DEFAULT '',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "bid_step_paise" INTEGER NOT NULL DEFAULT 0,
    "bid_max_paise" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "taxi_vehicle_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taxi_fares" (
    "id" UUID NOT NULL,
    "vehicle_type_id" UUID NOT NULL,
    "city_id" UUID NOT NULL,
    "zone_id" UUID,
    "service" TEXT NOT NULL,
    "rule" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "updated_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "taxi_fares_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taxi_surge_slots" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "zone_ids" UUID[],
    "vehicle_type_ids" UUID[],
    "days" INTEGER[],
    "start_time" TEXT NOT NULL,
    "end_time" TEXT NOT NULL,
    "bps" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "taxi_surge_slots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taxi_goods_types" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "weight_slots" JSONB NOT NULL DEFAULT '[]',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "taxi_goods_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taxi_rides" (
    "order_id" UUID NOT NULL,
    "service" TEXT NOT NULL,
    "vehicle_type_id" UUID NOT NULL,
    "zone_id" UUID NOT NULL,
    "driver_id" UUID,
    "live_customer_id" UUID,
    "live_driver_id" UUID,
    "pickup_latitude" DOUBLE PRECISION NOT NULL,
    "pickup_longitude" DOUBLE PRECISION NOT NULL,
    "pickup_address" TEXT NOT NULL,
    "drop_latitude" DOUBLE PRECISION NOT NULL,
    "drop_longitude" DOUBLE PRECISION NOT NULL,
    "drop_address" TEXT NOT NULL,
    "stops" JSONB NOT NULL DEFAULT '[]',
    "distance_meters" INTEGER NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "rule" JSONB NOT NULL,
    "fare" JSONB NOT NULL,
    "waiting_paise" INTEGER NOT NULL DEFAULT 0,
    "due_paise" INTEGER NOT NULL DEFAULT 0,
    "boost_paise" INTEGER NOT NULL DEFAULT 0,
    "tip_paise" INTEGER NOT NULL DEFAULT 0,
    "discount_paise" INTEGER NOT NULL DEFAULT 0,
    "promo_id" UUID,
    "insurance_paise" INTEGER NOT NULL DEFAULT 0,
    "insurance" TEXT NOT NULL DEFAULT '',
    "driver_paise" INTEGER NOT NULL DEFAULT 0,
    "parcel" JSONB,
    "outstation" JSONB,
    "payment_method" TEXT NOT NULL,
    "payment_status" TEXT NOT NULL DEFAULT 'pending',
    "start_otp" TEXT NOT NULL,
    "start_otp_attempts" INTEGER NOT NULL DEFAULT 0,
    "drop_otp" TEXT,
    "drop_otp_attempts" INTEGER NOT NULL DEFAULT 0,
    "scheduled_for" TIMESTAMPTZ(3) NOT NULL,
    "search_started_at" TIMESTAMPTZ(3),
    "search_round" INTEGER NOT NULL DEFAULT 0,
    "searched_at" TIMESTAMPTZ(3),
    "accepted_at" TIMESTAMPTZ(3),
    "arrived_at" TIMESTAMPTZ(3),
    "started_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "settled_at" TIMESTAMPTZ(3),
    "cancelled_by" TEXT,
    "cancel_reason" TEXT NOT NULL DEFAULT '',
    "cancel_fee_paise" INTEGER NOT NULL DEFAULT 0,
    "rating" INTEGER,
    "review" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "taxi_rides_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "taxi_offers" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "driver_id" UUID NOT NULL,
    "round" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'offered',
    "bid_paise" INTEGER NOT NULL DEFAULT 0,
    "distance_meters" INTEGER NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "taxi_offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taxi_dues" (
    "order_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "recovered_by_order_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "taxi_dues_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "taxi_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "taxi_settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "taxi_promos" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "discount" JSONB NOT NULL,
    "max_discount_paise" INTEGER NOT NULL DEFAULT 0,
    "min_fare_paise" INTEGER NOT NULL DEFAULT 0,
    "zone_ids" UUID[],
    "vehicle_type_ids" UUID[],
    "is_first_ride_only" BOOLEAN NOT NULL DEFAULT false,
    "usage_limit" INTEGER,
    "per_user_limit" INTEGER,
    "starts_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "taxi_promos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taxi_insurance_plans" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "price_paise" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "taxi_insurance_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taxi_messages" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "sender_id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "taxi_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taxi_sos" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "order_id" UUID,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "open_for" UUID,
    "status" TEXT NOT NULL DEFAULT 'open',
    "note" TEXT NOT NULL DEFAULT '',
    "handled_by" UUID,
    "resolved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "taxi_sos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taxi_contacts" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "taxi_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taxi_tickets" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "order_id" UUID,
    "category" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "taxi_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taxi_ticket_messages" (
    "id" UUID NOT NULL,
    "ticket_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "is_staff" BOOLEAN NOT NULL DEFAULT false,
    "text" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "taxi_ticket_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taxi_referrals" (
    "account_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "referred_by_id" UUID,
    "rewarded_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "taxi_referrals_pkey" PRIMARY KEY ("account_id")
);

-- CreateTable
CREATE TABLE "taxi_rental_stores" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "taxi_rental_stores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taxi_rental_vehicles" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "seats" INTEGER NOT NULL,
    "image_url" TEXT NOT NULL DEFAULT '',
    "store_ids" UUID[],
    "units_per_store" INTEGER NOT NULL DEFAULT 1,
    "packages" JSONB NOT NULL,
    "advance_bps" INTEGER NOT NULL DEFAULT 0,
    "free_cancel_hours" INTEGER NOT NULL DEFAULT 24,
    "cancel_fee_bps" INTEGER NOT NULL DEFAULT 2000,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "taxi_rental_vehicles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taxi_rentals" (
    "order_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "package" JSONB NOT NULL,
    "pickup_at" TIMESTAMPTZ(3) NOT NULL,
    "return_at" TIMESTAMPTZ(3) NOT NULL,
    "advance_paise" INTEGER NOT NULL DEFAULT 0,
    "paid_paise" INTEGER NOT NULL DEFAULT 0,
    "refund_paise" INTEGER NOT NULL DEFAULT 0,
    "registration_number" TEXT NOT NULL DEFAULT '',
    "handed_over_at" TIMESTAMPTZ(3),
    "returned_at" TIMESTAMPTZ(3),
    "meter_start" INTEGER,
    "meter_end" INTEGER,
    "bill" JSONB,
    "cancel_reason" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "taxi_rentals_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "taxi_rental_quotes" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "details" TEXT NOT NULL,
    "pickup_at" TIMESTAMPTZ(3) NOT NULL,
    "return_at" TIMESTAMPTZ(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "quoted_paise" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "taxi_rental_quotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "order_id" UUID,
    "amount_paise" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'created',
    "provider_order_id" TEXT NOT NULL,
    "provider_payment_id" TEXT,
    "paid_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallet_entries" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wallet_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "withdrawals" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "pay_to" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "rejection_reason" TEXT NOT NULL DEFAULT '',
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "withdrawals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "taxi_cities_name_key" ON "taxi_cities"("name");

-- CreateIndex
CREATE INDEX "taxi_zones_city_id_idx" ON "taxi_zones"("city_id");

-- CreateIndex
CREATE UNIQUE INDEX "taxi_vehicle_types_name_key" ON "taxi_vehicle_types"("name");

-- CreateIndex
CREATE INDEX "taxi_fares_city_id_vehicle_type_id_service_idx" ON "taxi_fares"("city_id", "vehicle_type_id", "service");

-- CreateIndex
CREATE UNIQUE INDEX "taxi_goods_types_name_key" ON "taxi_goods_types"("name");

-- CreateIndex
CREATE UNIQUE INDEX "taxi_rides_live_customer_id_key" ON "taxi_rides"("live_customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "taxi_rides_live_driver_id_key" ON "taxi_rides"("live_driver_id");

-- CreateIndex
CREATE INDEX "taxi_rides_driver_id_created_at_idx" ON "taxi_rides"("driver_id", "created_at");

-- CreateIndex
CREATE INDEX "taxi_rides_promo_id_idx" ON "taxi_rides"("promo_id");

-- CreateIndex
CREATE INDEX "taxi_rides_zone_id_created_at_idx" ON "taxi_rides"("zone_id", "created_at");

-- CreateIndex
CREATE INDEX "taxi_offers_driver_id_status_expires_at_idx" ON "taxi_offers"("driver_id", "status", "expires_at");

-- CreateIndex
CREATE INDEX "taxi_offers_status_expires_at_idx" ON "taxi_offers"("status", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "taxi_offers_order_id_driver_id_key" ON "taxi_offers"("order_id", "driver_id");

-- CreateIndex
CREATE INDEX "taxi_dues_customer_id_recovered_by_order_id_idx" ON "taxi_dues"("customer_id", "recovered_by_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "taxi_promos_code_key" ON "taxi_promos"("code");

-- CreateIndex
CREATE UNIQUE INDEX "taxi_insurance_plans_name_key" ON "taxi_insurance_plans"("name");

-- CreateIndex
CREATE INDEX "taxi_messages_order_id_created_at_idx" ON "taxi_messages"("order_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "taxi_sos_open_for_key" ON "taxi_sos"("open_for");

-- CreateIndex
CREATE INDEX "taxi_sos_status_created_at_idx" ON "taxi_sos"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "taxi_contacts_account_id_phone_key" ON "taxi_contacts"("account_id", "phone");

-- CreateIndex
CREATE INDEX "taxi_tickets_account_id_created_at_idx" ON "taxi_tickets"("account_id", "created_at");

-- CreateIndex
CREATE INDEX "taxi_tickets_status_updated_at_idx" ON "taxi_tickets"("status", "updated_at");

-- CreateIndex
CREATE INDEX "taxi_ticket_messages_ticket_id_created_at_idx" ON "taxi_ticket_messages"("ticket_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "taxi_referrals_code_key" ON "taxi_referrals"("code");

-- CreateIndex
CREATE INDEX "taxi_referrals_referred_by_id_idx" ON "taxi_referrals"("referred_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "taxi_rental_stores_name_key" ON "taxi_rental_stores"("name");

-- CreateIndex
CREATE UNIQUE INDEX "taxi_rental_vehicles_name_key" ON "taxi_rental_vehicles"("name");

-- CreateIndex
CREATE INDEX "taxi_rentals_vehicle_id_store_id_pickup_at_idx" ON "taxi_rentals"("vehicle_id", "store_id", "pickup_at");

-- CreateIndex
CREATE INDEX "taxi_rental_quotes_account_id_created_at_idx" ON "taxi_rental_quotes"("account_id", "created_at");

-- CreateIndex
CREATE INDEX "taxi_rental_quotes_status_created_at_idx" ON "taxi_rental_quotes"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "payments_provider_order_id_key" ON "payments"("provider_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_provider_payment_id_key" ON "payments"("provider_payment_id");

-- CreateIndex
CREATE INDEX "payments_order_id_idx" ON "payments"("order_id");

-- CreateIndex
CREATE INDEX "payments_account_id_created_at_idx" ON "payments"("account_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_entries_reference_key" ON "wallet_entries"("reference");

-- CreateIndex
CREATE INDEX "wallet_entries_account_id_created_at_idx" ON "wallet_entries"("account_id", "created_at");

-- CreateIndex
CREATE INDEX "withdrawals_status_created_at_idx" ON "withdrawals"("status", "created_at");

-- CreateIndex
CREATE INDEX "withdrawals_account_id_created_at_idx" ON "withdrawals"("account_id", "created_at");

-- AddForeignKey
ALTER TABLE "taxi_zones" ADD CONSTRAINT "taxi_zones_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "taxi_cities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taxi_fares" ADD CONSTRAINT "taxi_fares_vehicle_type_id_fkey" FOREIGN KEY ("vehicle_type_id") REFERENCES "taxi_vehicle_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taxi_fares" ADD CONSTRAINT "taxi_fares_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "taxi_cities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taxi_fares" ADD CONSTRAINT "taxi_fares_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "taxi_zones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taxi_rides" ADD CONSTRAINT "taxi_rides_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taxi_rides" ADD CONSTRAINT "taxi_rides_vehicle_type_id_fkey" FOREIGN KEY ("vehicle_type_id") REFERENCES "taxi_vehicle_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taxi_rides" ADD CONSTRAINT "taxi_rides_promo_id_fkey" FOREIGN KEY ("promo_id") REFERENCES "taxi_promos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taxi_offers" ADD CONSTRAINT "taxi_offers_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "taxi_rides"("order_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taxi_messages" ADD CONSTRAINT "taxi_messages_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "taxi_rides"("order_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taxi_ticket_messages" ADD CONSTRAINT "taxi_ticket_messages_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "taxi_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taxi_rentals" ADD CONSTRAINT "taxi_rentals_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taxi_rentals" ADD CONSTRAINT "taxi_rentals_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "taxi_rental_vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taxi_rentals" ADD CONSTRAINT "taxi_rentals_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "taxi_rental_stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_entries" ADD CONSTRAINT "wallet_entries_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "withdrawals" ADD CONSTRAINT "withdrawals_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
