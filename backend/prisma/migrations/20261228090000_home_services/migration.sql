-- CreateTable
CREATE TABLE "home_service_categories" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "image" TEXT NOT NULL DEFAULT '',
    "badge" TEXT NOT NULL DEFAULT '',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_coming_soon" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "home_service_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "home_service_groups" (
    "id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "home_service_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "home_service_items" (
    "id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "group_id" UUID,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "image" TEXT NOT NULL DEFAULT '',
    "price_paise" INTEGER NOT NULL,
    "original_price_paise" INTEGER NOT NULL DEFAULT 0,
    "duration_minutes" INTEGER NOT NULL DEFAULT 0,
    "includes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_popular" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "rating_sum" INTEGER NOT NULL DEFAULT 0,
    "rating_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "home_service_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "home_service_banners" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "image" TEXT NOT NULL,
    "category_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "home_service_banners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "home_service_professionals" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "category_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "home_service_professionals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "home_service_bookings" (
    "order_id" UUID NOT NULL,
    "contact_name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "address" JSONB NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "scheduled_at" TIMESTAMPTZ(3) NOT NULL,
    "payment_method" TEXT NOT NULL,
    "paid_at" TIMESTAMPTZ(3),
    "items" JSONB NOT NULL,
    "items_paise" INTEGER NOT NULL,
    "savings_paise" INTEGER NOT NULL DEFAULT 0,
    "visit_fee_paise" INTEGER NOT NULL DEFAULT 0,
    "professional_id" UUID,
    "cancel_reason" TEXT NOT NULL DEFAULT '',
    "rating" INTEGER,
    "review" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "home_service_bookings_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "home_service_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "home_service_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "home_service_categories_name_key" ON "home_service_categories"("name");

-- CreateIndex
CREATE UNIQUE INDEX "home_service_groups_category_id_name_key" ON "home_service_groups"("category_id", "name");

-- CreateIndex
CREATE INDEX "home_service_items_category_id_sort_order_idx" ON "home_service_items"("category_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "home_service_professionals_phone_key" ON "home_service_professionals"("phone");

-- CreateIndex
CREATE INDEX "home_service_bookings_scheduled_at_idx" ON "home_service_bookings"("scheduled_at");

-- CreateIndex
CREATE INDEX "home_service_bookings_professional_id_idx" ON "home_service_bookings"("professional_id");

-- AddForeignKey
ALTER TABLE "home_service_groups" ADD CONSTRAINT "home_service_groups_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "home_service_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "home_service_items" ADD CONSTRAINT "home_service_items_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "home_service_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "home_service_items" ADD CONSTRAINT "home_service_items_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "home_service_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "home_service_banners" ADD CONSTRAINT "home_service_banners_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "home_service_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "home_service_bookings" ADD CONSTRAINT "home_service_bookings_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "home_service_bookings" ADD CONSTRAINT "home_service_bookings_professional_id_fkey" FOREIGN KEY ("professional_id") REFERENCES "home_service_professionals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

