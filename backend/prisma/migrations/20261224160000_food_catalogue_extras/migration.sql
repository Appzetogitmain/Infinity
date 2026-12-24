-- AlterTable
ALTER TABLE "food_items" ADD COLUMN     "brand_id" UUID,
ADD COLUMN     "in_store_99" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "is_recommended" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "mrp_paise" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "food_restaurants" ADD COLUMN     "logo" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "rating_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "rating_sum" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "food_brands" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "logo" TEXT NOT NULL DEFAULT '',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "food_brands_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_banners" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "image" TEXT NOT NULL,
    "link_type" TEXT NOT NULL DEFAULT 'none',
    "link_value" TEXT NOT NULL DEFAULT '',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "starts_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "food_banners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_favorites" (
    "customer_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "target_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "food_favorites_pkey" PRIMARY KEY ("customer_id","kind","target_id")
);

-- CreateTable
CREATE TABLE "food_reviews" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "restaurant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "customer_name" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT NOT NULL DEFAULT '',
    "is_hidden" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "food_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "food_banners_is_active_sort_order_idx" ON "food_banners"("is_active", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "food_reviews_order_id_key" ON "food_reviews"("order_id");

-- CreateIndex
CREATE INDEX "food_reviews_restaurant_id_created_at_idx" ON "food_reviews"("restaurant_id", "created_at");

-- CreateIndex
CREATE INDEX "food_reviews_customer_id_idx" ON "food_reviews"("customer_id");

-- CreateIndex
CREATE INDEX "food_items_brand_id_idx" ON "food_items"("brand_id");

-- AddForeignKey
ALTER TABLE "food_items" ADD CONSTRAINT "food_items_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "food_brands"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_reviews" ADD CONSTRAINT "food_reviews_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "food_orders"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_reviews" ADD CONSTRAINT "food_reviews_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "food_restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
