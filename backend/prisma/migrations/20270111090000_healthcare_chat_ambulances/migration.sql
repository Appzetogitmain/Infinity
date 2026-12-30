-- AlterTable
ALTER TABLE "health_appointments" ADD COLUMN     "chat_consent_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "health_messages" (
    "id" UUID NOT NULL,
    "appointment_id" UUID NOT NULL,
    "side" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "health_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "health_ambulances" (
    "id" UUID NOT NULL,
    "place_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "registration_number" TEXT NOT NULL,
    "is_day_and_night" BOOLEAN NOT NULL,
    "radius_km" INTEGER NOT NULL,
    "fare_note" TEXT NOT NULL DEFAULT '',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "rejection_reason" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "health_ambulances_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "health_messages_appointment_id_created_at_idx" ON "health_messages"("appointment_id", "created_at");

-- CreateIndex
CREATE INDEX "health_ambulances_place_id_idx" ON "health_ambulances"("place_id");

-- CreateIndex
CREATE INDEX "health_ambulances_status_idx" ON "health_ambulances"("status");

-- AddForeignKey
ALTER TABLE "health_messages" ADD CONSTRAINT "health_messages_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "health_appointments"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "health_ambulances" ADD CONSTRAINT "health_ambulances_place_id_fkey" FOREIGN KEY ("place_id") REFERENCES "health_places"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
