-- AlterTable
ALTER TABLE "food_categories" ADD COLUMN     "approval_status" TEXT NOT NULL DEFAULT 'approved',
ADD COLUMN     "created_by_id" UUID,
ADD COLUMN     "diet_scope" TEXT NOT NULL DEFAULT 'both',
ADD COLUMN     "parent_id" UUID,
ADD COLUMN     "pending_edit" JSONB,
ADD COLUMN     "rejection_reason" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "zone_id" UUID;

-- CreateIndex
CREATE INDEX "food_categories_parent_id_idx" ON "food_categories"("parent_id");

-- AddForeignKey
ALTER TABLE "food_categories" ADD CONSTRAINT "food_categories_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "food_restaurants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_categories" ADD CONSTRAINT "food_categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "food_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_categories" ADD CONSTRAINT "food_categories_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "food_zones"("id") ON DELETE SET NULL ON UPDATE CASCADE;
