-- AlterTable
ALTER TABLE "food_document_types" ADD COLUMN     "ask_expiry" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "ask_number" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "number_label" TEXT NOT NULL DEFAULT '';
