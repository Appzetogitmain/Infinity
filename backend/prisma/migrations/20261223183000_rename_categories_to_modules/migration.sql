-- Rename only: the rows stay.
ALTER TABLE "categories" RENAME TO "modules";
ALTER TABLE "modules" RENAME CONSTRAINT "categories_pkey" TO "modules_pkey";
ALTER TABLE "modules" RENAME CONSTRAINT "categories_parent_id_fkey" TO "modules_parent_id_fkey";
ALTER INDEX "categories_slug_key" RENAME TO "modules_slug_key";
ALTER INDEX "categories_parent_id_idx" RENAME TO "modules_parent_id_idx";
