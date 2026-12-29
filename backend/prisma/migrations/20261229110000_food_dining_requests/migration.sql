-- AlterTable
ALTER TABLE "food_dining" ADD COLUMN     "access" TEXT NOT NULL DEFAULT 'locked',
ADD COLUMN     "reject_reason" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "requested_at" TIMESTAMPTZ(3);
