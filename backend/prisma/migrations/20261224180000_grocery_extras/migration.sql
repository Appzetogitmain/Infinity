-- AlterTable
ALTER TABLE "grocery_stores" ADD COLUMN     "rating_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "rating_sum" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "grocery_favorites" (
    "customer_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "target_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "grocery_favorites_pkey" PRIMARY KEY ("customer_id","kind","target_id")
);

-- CreateTable
CREATE TABLE "grocery_reviews" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "customer_name" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT NOT NULL DEFAULT '',
    "is_hidden" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "grocery_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "grocery_reviews_order_id_key" ON "grocery_reviews"("order_id");

-- CreateIndex
CREATE INDEX "grocery_reviews_store_id_created_at_idx" ON "grocery_reviews"("store_id", "created_at");

-- CreateIndex
CREATE INDEX "grocery_reviews_customer_id_idx" ON "grocery_reviews"("customer_id");

-- AddForeignKey
ALTER TABLE "grocery_reviews" ADD CONSTRAINT "grocery_reviews_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "grocery_orders"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grocery_reviews" ADD CONSTRAINT "grocery_reviews_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "grocery_stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
