-- Fitness & Sports (M07): closures of a venue, a change of trainer, and reminders. Only adds; every new column is empty or has a default.
-- AlterTable
ALTER TABLE "fitness_memberships" ADD COLUMN     "closed_days" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "reminded_days" INTEGER;

-- AlterTable
ALTER TABLE "fitness_sessions" ADD COLUMN     "trainer_before" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "trainer_changed_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "fitness_bookings" ADD COLUMN     "reminded_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "fitness_venue_closures" (
    "id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "from_day" DATE NOT NULL,
    "to_day" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fitness_venue_closures_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "fitness_venue_closures_venue_id_to_day_idx" ON "fitness_venue_closures"("venue_id", "to_day");

-- AddForeignKey
ALTER TABLE "fitness_venue_closures" ADD CONSTRAINT "fitness_venue_closures_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "fitness_venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
