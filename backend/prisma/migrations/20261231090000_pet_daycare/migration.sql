-- AlterTable
ALTER TABLE "pet_stays" ADD COLUMN     "is_trial" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "pet_trials" (
    "id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "pet_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "result" TEXT NOT NULL,
    "energy" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_trials_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pet_trials_pet_id_idx" ON "pet_trials"("pet_id");

-- CreateIndex
CREATE UNIQUE INDEX "pet_trials_provider_id_pet_id_key" ON "pet_trials"("provider_id", "pet_id");

-- AddForeignKey
ALTER TABLE "pet_trials" ADD CONSTRAINT "pet_trials_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_trials" ADD CONSTRAINT "pet_trials_pet_id_fkey" FOREIGN KEY ("pet_id") REFERENCES "pet_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

