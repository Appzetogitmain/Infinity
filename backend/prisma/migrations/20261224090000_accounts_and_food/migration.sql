-- CreateTable
CREATE TABLE "accounts" (
    "id" UUID NOT NULL,
    "phone" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "email" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account_sessions" (
    "id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "account_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "account_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "otp_challenges" (
    "id" UUID NOT NULL,
    "purpose" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "consumed_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "otp_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "drivers" (
    "account_id" UUID NOT NULL,
    "vehicle_type" TEXT NOT NULL,
    "vehicle_number" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "rejection_reason" TEXT NOT NULL DEFAULT '',
    "is_online" BOOLEAN NOT NULL DEFAULT false,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "located_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "drivers_pkey" PRIMARY KEY ("account_id")
);

-- CreateTable
CREATE TABLE "food_restaurants" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "owner_name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "address_line" TEXT NOT NULL,
    "area" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "pincode" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "cuisines" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_pure_veg" BOOLEAN NOT NULL DEFAULT false,
    "fssai_number" TEXT NOT NULL,
    "gst_number" TEXT NOT NULL DEFAULT '',
    "cover_image" TEXT NOT NULL DEFAULT '',
    "prep_minutes" INTEGER NOT NULL DEFAULT 30,
    "opening_hours" JSONB NOT NULL DEFAULT '{}',
    "holidays" JSONB NOT NULL DEFAULT '[]',
    "is_accepting_orders" BOOLEAN NOT NULL DEFAULT true,
    "paused_until" TIMESTAMPTZ(3),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "rejection_reason" TEXT NOT NULL DEFAULT '',
    "price_includes_gst" BOOLEAN NOT NULL DEFAULT false,
    "service_radius_km" DOUBLE PRECISION,
    "commission_bps" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "food_restaurants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_categories" (
    "id" UUID NOT NULL,
    "restaurant_id" UUID,
    "name" TEXT NOT NULL,
    "image" TEXT NOT NULL DEFAULT '',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "food_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_items" (
    "id" UUID NOT NULL,
    "restaurant_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "image" TEXT NOT NULL DEFAULT '',
    "price_paise" INTEGER NOT NULL,
    "price_includes_gst" BOOLEAN,
    "food_type" TEXT NOT NULL,
    "dietary_tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_available" BOOLEAN NOT NULL DEFAULT true,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "is_free_delivery" BOOLEAN NOT NULL DEFAULT false,
    "min_quantity" INTEGER NOT NULL DEFAULT 1,
    "max_quantity" INTEGER NOT NULL DEFAULT 0,
    "packaging_paise" INTEGER NOT NULL DEFAULT 0,
    "packaging_units" INTEGER NOT NULL DEFAULT 1,
    "available_days" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "meal_times" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "approval_status" TEXT NOT NULL DEFAULT 'pending',
    "rejection_reason" TEXT NOT NULL DEFAULT '',
    "pending_edit" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "food_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_variants" (
    "id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "min_quantity" INTEGER,
    "max_quantity" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "food_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_addons" (
    "id" UUID NOT NULL,
    "restaurant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "is_available" BOOLEAN NOT NULL DEFAULT true,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "approval_status" TEXT NOT NULL DEFAULT 'pending',
    "rejection_reason" TEXT NOT NULL DEFAULT '',
    "pending_edit" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "food_addons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_item_addons" (
    "item_id" UUID NOT NULL,
    "addon_id" UUID NOT NULL,

    CONSTRAINT "food_item_addons_pkey" PRIMARY KEY ("item_id","addon_id")
);

-- CreateTable
CREATE TABLE "food_coupons" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "restaurant_id" UUID,
    "discount_type" TEXT NOT NULL,
    "percent_bps" INTEGER NOT NULL DEFAULT 0,
    "flat_paise" INTEGER NOT NULL DEFAULT 0,
    "max_discount_paise" INTEGER NOT NULL DEFAULT 0,
    "min_order_paise" INTEGER NOT NULL DEFAULT 0,
    "is_first_order_only" BOOLEAN NOT NULL DEFAULT false,
    "usage_limit" INTEGER,
    "per_user_limit" INTEGER,
    "used_count" INTEGER NOT NULL DEFAULT 0,
    "starts_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "food_coupons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "food_settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "food_orders" (
    "order_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "restaurant_id" UUID NOT NULL,
    "driver_id" UUID,
    "customer_name" TEXT NOT NULL,
    "customer_phone" TEXT NOT NULL,
    "address" JSONB NOT NULL,
    "distance_km" DOUBLE PRECISION NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "send_cutlery" BOOLEAN NOT NULL DEFAULT true,
    "bill" JSONB NOT NULL,
    "coupon_id" UUID,
    "payment_method" TEXT NOT NULL,
    "payment_status" TEXT NOT NULL,
    "delivery_otp" TEXT NOT NULL,
    "otp_attempts" INTEGER NOT NULL DEFAULT 0,
    "otp_locked_until" TIMESTAMPTZ(3),
    "commission_bps" INTEGER NOT NULL,
    "cancel_policy" JSONB NOT NULL,
    "rider_pay_paise" INTEGER NOT NULL,
    "restaurant_paise" INTEGER,
    "commission_paise" INTEGER,
    "platform_paise" INTEGER,
    "accepted_at" TIMESTAMPTZ(3),
    "delivered_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "food_orders_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "food_order_items" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "variant_name" TEXT NOT NULL DEFAULT '',
    "food_type" TEXT NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "addons" JSONB NOT NULL DEFAULT '[]',
    "sort_order" INTEGER NOT NULL,

    CONSTRAINT "food_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "accounts_phone_role_key" ON "accounts"("phone", "role");

-- CreateIndex
CREATE UNIQUE INDEX "account_sessions_token_hash_key" ON "account_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "account_sessions_account_id_idx" ON "account_sessions"("account_id");

-- CreateIndex
CREATE INDEX "otp_challenges_purpose_phone_created_at_idx" ON "otp_challenges"("purpose", "phone", "created_at");

-- CreateIndex
CREATE INDEX "drivers_status_created_at_idx" ON "drivers"("status", "created_at");

-- CreateIndex
CREATE INDEX "food_restaurants_owner_id_idx" ON "food_restaurants"("owner_id");

-- CreateIndex
CREATE INDEX "food_restaurants_status_city_idx" ON "food_restaurants"("status", "city");

-- CreateIndex
CREATE INDEX "food_categories_restaurant_id_sort_order_idx" ON "food_categories"("restaurant_id", "sort_order");

-- CreateIndex
CREATE INDEX "food_items_restaurant_id_approval_status_idx" ON "food_items"("restaurant_id", "approval_status");

-- CreateIndex
CREATE INDEX "food_items_category_id_idx" ON "food_items"("category_id");

-- CreateIndex
CREATE INDEX "food_items_approval_status_created_at_idx" ON "food_items"("approval_status", "created_at");

-- CreateIndex
CREATE INDEX "food_variants_item_id_idx" ON "food_variants"("item_id");

-- CreateIndex
CREATE INDEX "food_addons_restaurant_id_idx" ON "food_addons"("restaurant_id");

-- CreateIndex
CREATE INDEX "food_addons_approval_status_created_at_idx" ON "food_addons"("approval_status", "created_at");

-- CreateIndex
CREATE INDEX "food_item_addons_addon_id_idx" ON "food_item_addons"("addon_id");

-- CreateIndex
CREATE UNIQUE INDEX "food_coupons_code_key" ON "food_coupons"("code");

-- CreateIndex
CREATE UNIQUE INDEX "food_orders_number_key" ON "food_orders"("number");

-- CreateIndex
CREATE INDEX "food_orders_restaurant_id_created_at_idx" ON "food_orders"("restaurant_id", "created_at");

-- CreateIndex
CREATE INDEX "food_orders_driver_id_created_at_idx" ON "food_orders"("driver_id", "created_at");

-- CreateIndex
CREATE INDEX "food_orders_coupon_id_idx" ON "food_orders"("coupon_id");

-- CreateIndex
CREATE INDEX "food_order_items_order_id_idx" ON "food_order_items"("order_id");

-- AddForeignKey
ALTER TABLE "account_sessions" ADD CONSTRAINT "account_sessions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drivers" ADD CONSTRAINT "drivers_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_categories" ADD CONSTRAINT "food_categories_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "food_restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_items" ADD CONSTRAINT "food_items_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "food_restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_items" ADD CONSTRAINT "food_items_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "food_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_variants" ADD CONSTRAINT "food_variants_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "food_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_addons" ADD CONSTRAINT "food_addons_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "food_restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_item_addons" ADD CONSTRAINT "food_item_addons_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "food_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_item_addons" ADD CONSTRAINT "food_item_addons_addon_id_fkey" FOREIGN KEY ("addon_id") REFERENCES "food_addons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_coupons" ADD CONSTRAINT "food_coupons_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "food_restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_orders" ADD CONSTRAINT "food_orders_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_orders" ADD CONSTRAINT "food_orders_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "food_restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_orders" ADD CONSTRAINT "food_orders_coupon_id_fkey" FOREIGN KEY ("coupon_id") REFERENCES "food_coupons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_order_items" ADD CONSTRAINT "food_order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "food_orders"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

