-- CreateTable
CREATE TABLE "grocery_subscribers" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "grocery_subscribers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grocery_feedback" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "role" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT NOT NULL DEFAULT '',
    "category" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "grocery_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grocery_safety_reports" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "role" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL,
    "order_id" UUID,
    "order_number" TEXT NOT NULL DEFAULT '',
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "status" TEXT NOT NULL DEFAULT 'open',
    "priority" TEXT NOT NULL DEFAULT 'medium',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "grocery_safety_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grocery_cash_blocks" (
    "customer_id" UUID NOT NULL,
    "blocked_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "grocery_cash_blocks_pkey" PRIMARY KEY ("customer_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "grocery_subscribers_email_key" ON "grocery_subscribers"("email");

-- CreateIndex
CREATE INDEX "grocery_subscribers_created_at_idx" ON "grocery_subscribers"("created_at");

-- CreateIndex
CREATE INDEX "grocery_feedback_created_at_idx" ON "grocery_feedback"("created_at");

-- CreateIndex
CREATE INDEX "grocery_feedback_account_id_idx" ON "grocery_feedback"("account_id");

-- CreateIndex
CREATE INDEX "grocery_safety_reports_status_created_at_idx" ON "grocery_safety_reports"("status", "created_at");

-- CreateIndex
CREATE INDEX "grocery_safety_reports_account_id_idx" ON "grocery_safety_reports"("account_id");
