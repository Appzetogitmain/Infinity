-- CreateTable
CREATE TABLE "food_zones" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "polygon" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "food_zones_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "food_zones_is_active_name_idx" ON "food_zones"("is_active", "name");
