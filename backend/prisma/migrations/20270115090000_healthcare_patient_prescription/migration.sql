-- AlterTable
ALTER TABLE "health_appointments" ADD COLUMN     "arrival_code" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "booked_for" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "is_arrival_checked" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "is_follow_up" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "patient_gender" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "health_intakes" (
    "appointment_id" UUID NOT NULL,
    "details" TEXT NOT NULL,
    "consent_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "health_intakes_pkey" PRIMARY KEY ("appointment_id")
);

-- CreateTable
CREATE TABLE "health_prescriptions" (
    "appointment_id" UUID NOT NULL,
    "details" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "health_prescriptions_pkey" PRIMARY KEY ("appointment_id")
);

-- CreateTable
CREATE TABLE "health_medical_logs" (
    "id" UUID NOT NULL,
    "appointment_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "health_medical_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "health_medical_logs_appointment_id_created_at_idx" ON "health_medical_logs"("appointment_id", "created_at");

-- AddForeignKey
ALTER TABLE "health_intakes" ADD CONSTRAINT "health_intakes_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "health_appointments"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "health_prescriptions" ADD CONSTRAINT "health_prescriptions_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "health_appointments"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

