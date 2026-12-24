-- AlterTable
ALTER TABLE "food_banners" ADD COLUMN     "accent_color" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "badge" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "cta_text" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "subtitle" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "text_position" TEXT NOT NULL DEFAULT 'center-left';
