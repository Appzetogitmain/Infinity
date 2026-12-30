-- CreateTable
CREATE TABLE "health_places" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "about" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL,
    "address_line" TEXT NOT NULL,
    "area" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "pincode" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "registration_number" TEXT NOT NULL,
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "hours" JSONB NOT NULL,
    "exceptions" JSONB NOT NULL DEFAULT '[]',
    "auto_confirm" BOOLEAN NOT NULL DEFAULT false,
    "is_taking_bookings" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "rejection_reason" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "health_places_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "health_doctors" (
    "id" UUID NOT NULL,
    "place_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "photo" TEXT NOT NULL DEFAULT '',
    "specialties" TEXT[],
    "qualification" TEXT NOT NULL,
    "council" TEXT NOT NULL,
    "registration_number" TEXT NOT NULL,
    "experience_years" INTEGER NOT NULL,
    "languages" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "about" TEXT NOT NULL DEFAULT '',
    "fee_paise" INTEGER NOT NULL,
    "minutes" INTEGER NOT NULL,
    "hours" JSONB,
    "exceptions" JSONB NOT NULL DEFAULT '[]',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "rejection_reason" TEXT NOT NULL DEFAULT '',
    "rating_sum" INTEGER NOT NULL DEFAULT 0,
    "rating_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "health_doctors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "health_appointments" (
    "order_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "place_id" UUID NOT NULL,
    "doctor_id" UUID NOT NULL,
    "patient_name" TEXT NOT NULL,
    "patient_age" INTEGER NOT NULL,
    "patient_phone" TEXT NOT NULL,
    "start_at" TIMESTAMPTZ(3) NOT NULL,
    "end_at" TIMESTAMPTZ(3) NOT NULL,
    "pay_by" TEXT NOT NULL,
    "paid_paise" INTEGER NOT NULL DEFAULT 0,
    "collected_paise" INTEGER NOT NULL DEFAULT 0,
    "collected_by" TEXT NOT NULL DEFAULT '',
    "refund_paise" INTEGER NOT NULL DEFAULT 0,
    "commission_paise" INTEGER NOT NULL DEFAULT 0,
    "commission_bps" INTEGER NOT NULL,
    "free_cancel_hours" INTEGER NOT NULL,
    "late_fee_bps" INTEGER NOT NULL,
    "answer_by" TIMESTAMPTZ(3),
    "reason" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "health_appointments_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "health_reviews" (
    "id" UUID NOT NULL,
    "appointment_id" UUID NOT NULL,
    "doctor_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "health_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "health_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "health_settings_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "health_places_owner_id_idx" ON "health_places"("owner_id");

-- CreateIndex
CREATE INDEX "health_places_status_latitude_idx" ON "health_places"("status", "latitude");

-- CreateIndex
CREATE INDEX "health_doctors_place_id_idx" ON "health_doctors"("place_id");

-- CreateIndex
CREATE INDEX "health_doctors_status_idx" ON "health_doctors"("status");

-- CreateIndex
CREATE UNIQUE INDEX "health_appointments_number_key" ON "health_appointments"("number");

-- CreateIndex
CREATE INDEX "health_appointments_place_id_start_at_idx" ON "health_appointments"("place_id", "start_at");

-- CreateIndex
CREATE INDEX "health_appointments_doctor_id_start_at_idx" ON "health_appointments"("doctor_id", "start_at");

-- CreateIndex
CREATE INDEX "health_appointments_answer_by_idx" ON "health_appointments"("answer_by");

-- CreateIndex
CREATE UNIQUE INDEX "health_reviews_appointment_id_key" ON "health_reviews"("appointment_id");

-- CreateIndex
CREATE INDEX "health_reviews_doctor_id_created_at_idx" ON "health_reviews"("doctor_id", "created_at");

-- AddForeignKey
ALTER TABLE "health_doctors" ADD CONSTRAINT "health_doctors_place_id_fkey" FOREIGN KEY ("place_id") REFERENCES "health_places"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "health_appointments" ADD CONSTRAINT "health_appointments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "health_appointments" ADD CONSTRAINT "health_appointments_place_id_fkey" FOREIGN KEY ("place_id") REFERENCES "health_places"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "health_appointments" ADD CONSTRAINT "health_appointments_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "health_doctors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "health_reviews" ADD CONSTRAINT "health_reviews_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "health_appointments"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "health_reviews" ADD CONSTRAINT "health_reviews_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "health_doctors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

