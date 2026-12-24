-- CreateTable
CREATE TABLE "food_document_types" (
    "id" UUID NOT NULL,
    "owner_kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "is_required" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "allowed_kinds" TEXT[] DEFAULT ARRAY['image', 'pdf']::TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "food_document_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_documents" (
    "id" UUID NOT NULL,
    "type_id" UUID NOT NULL,
    "owner_kind" TEXT NOT NULL,
    "owner_id" UUID NOT NULL,
    "file_path" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "rejection_reason" TEXT NOT NULL DEFAULT '',
    "reviewed_by" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "number" TEXT NOT NULL DEFAULT '',
    "expires_on" DATE,
    "uploaded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "food_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "food_document_types_owner_kind_sort_order_idx" ON "food_document_types"("owner_kind", "sort_order");

-- CreateIndex
CREATE INDEX "food_documents_owner_kind_status_uploaded_at_idx" ON "food_documents"("owner_kind", "status", "uploaded_at");

-- CreateIndex
CREATE INDEX "food_documents_type_id_idx" ON "food_documents"("type_id");

-- CreateIndex
CREATE UNIQUE INDEX "food_documents_owner_kind_owner_id_type_id_key" ON "food_documents"("owner_kind", "owner_id", "type_id");

-- AddForeignKey
ALTER TABLE "food_documents" ADD CONSTRAINT "food_documents_type_id_fkey" FOREIGN KEY ("type_id") REFERENCES "food_document_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
