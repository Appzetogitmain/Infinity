-- AlterTable
ALTER TABLE "food_table_bookings" ADD COLUMN     "bill_items" JSONB NOT NULL DEFAULT '[]';
