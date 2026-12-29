-- CreateTable
CREATE TABLE "food_dining" (
    "restaurant_id" UUID NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT false,
    "is_allowed" BOOLEAN NOT NULL DEFAULT true,
    "cost_for_two_paise" INTEGER NOT NULL DEFAULT 0,
    "open_time" TEXT NOT NULL DEFAULT '',
    "close_time" TEXT NOT NULL DEFAULT '',
    "seats" INTEGER NOT NULL DEFAULT 0,
    "about" TEXT NOT NULL DEFAULT '',
    "amenities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "cover_image" TEXT NOT NULL DEFAULT '',
    "food_photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "place_photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "menu_photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "commission_bps" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "food_dining_pkey" PRIMARY KEY ("restaurant_id")
);

-- CreateTable
CREATE TABLE "food_table_bookings" (
    "order_id" UUID NOT NULL,
    "number" SERIAL NOT NULL,
    "restaurant_id" UUID NOT NULL,
    "customer_name" TEXT NOT NULL,
    "customer_phone" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "guests" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "reason" TEXT NOT NULL DEFAULT '',
    "commission_bps" INTEGER NOT NULL,
    "food_paise" INTEGER NOT NULL DEFAULT 0,
    "gst_bps" INTEGER NOT NULL DEFAULT 0,
    "gst_paise" INTEGER NOT NULL DEFAULT 0,
    "total_paise" INTEGER NOT NULL DEFAULT 0,
    "payment_status" TEXT NOT NULL DEFAULT 'none',
    "payment_method" TEXT NOT NULL DEFAULT '',
    "paid_at" TIMESTAMPTZ(3),
    "commission_paise" INTEGER,
    "restaurant_paise" INTEGER,
    "rating" INTEGER,
    "comment" TEXT NOT NULL DEFAULT '',
    "reviewed_at" TIMESTAMPTZ(3),
    "is_review_hidden" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "food_table_bookings_pkey" PRIMARY KEY ("order_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "food_table_bookings_number_key" ON "food_table_bookings"("number");

-- CreateIndex
CREATE INDEX "food_table_bookings_restaurant_id_starts_at_idx" ON "food_table_bookings"("restaurant_id", "starts_at");

-- CreateIndex
CREATE INDEX "food_table_bookings_created_at_idx" ON "food_table_bookings"("created_at");

-- AddForeignKey
ALTER TABLE "food_dining" ADD CONSTRAINT "food_dining_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "food_restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_table_bookings" ADD CONSTRAINT "food_table_bookings_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_table_bookings" ADD CONSTRAINT "food_table_bookings_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "food_restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

