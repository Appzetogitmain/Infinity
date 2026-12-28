-- AlterTable
ALTER TABLE "pet_profiles" ADD COLUMN     "length_cm" INTEGER,
ADD COLUMN     "neck_mm" INTEGER;

-- AlterTable
ALTER TABLE "pet_providers" ADD COLUMN     "pause_reason" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "paused_at" TIMESTAMPTZ(3),
ADD COLUMN     "takes_aggressive" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "pet_bookings" ADD COLUMN     "pack_id" UUID;

-- CreateTable
CREATE TABLE "pet_adoption_listings" (
    "id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "is_reserved" BOOLEAN NOT NULL DEFAULT false,
    "approved_id" UUID,
    "hidden_at" TIMESTAMPTZ(3),
    "remove_reason" TEXT NOT NULL DEFAULT '',
    "live_id" UUID,
    "next_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_adoption_listings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_adoption_versions" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "species" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "photo_hashes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "marks" JSONB NOT NULL,
    "has_photo_match" BOOLEAN NOT NULL DEFAULT false,
    "state" TEXT NOT NULL DEFAULT 'review',
    "reason" TEXT NOT NULL DEFAULT '',
    "sent_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(3),
    "decided_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_adoption_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_adoption_applications" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'submitted',
    "full_name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "answer_by" TIMESTAMPTZ(3) NOT NULL,
    "meeting_kind" TEXT NOT NULL DEFAULT '',
    "meeting_at" TIMESTAMPTZ(3),
    "meeting_place" TEXT NOT NULL DEFAULT '',
    "meeting_note" TEXT NOT NULL DEFAULT '',
    "meeting_answer" TEXT NOT NULL DEFAULT 'waiting',
    "meeting_wish" TEXT NOT NULL DEFAULT '',
    "agreement" TEXT NOT NULL DEFAULT '',
    "sign_by" TIMESTAMPTZ(3),
    "signed_name" TEXT NOT NULL DEFAULT '',
    "signed_at" TIMESTAMPTZ(3),
    "code" TEXT NOT NULL DEFAULT '',
    "code_attempts" INTEGER NOT NULL DEFAULT 0,
    "adopted_at" TIMESTAMPTZ(3),
    "pet_id" UUID,
    "end_reason" TEXT NOT NULL DEFAULT '',
    "return_asked_at" TIMESTAMPTZ(3),
    "return_reason" TEXT NOT NULL DEFAULT '',
    "return_day" TIMESTAMPTZ(3),
    "return_note" TEXT NOT NULL DEFAULT '',
    "returned_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_adoption_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_adoption_questions" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL DEFAULT '',
    "answered_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_adoption_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_adoption_follow_ups" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "months" INTEGER NOT NULL,
    "due_on" DATE NOT NULL,
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "note" TEXT NOT NULL DEFAULT '',
    "sent_at" TIMESTAMPTZ(3),
    "answer" TEXT NOT NULL DEFAULT '',
    "answered_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_adoption_follow_ups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_adoption_events" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "application_id" UUID,
    "actor" TEXT NOT NULL,
    "actor_id" UUID,
    "from_status" TEXT NOT NULL,
    "to_status" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_adoption_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_adoption_reports" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "closed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_adoption_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_insurance_pages" (
    "provider_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'waiting',
    "latest" JSONB NOT NULL,
    "sent_at" TIMESTAMPTZ(3) NOT NULL,
    "refusal_reason" TEXT NOT NULL DEFAULT '',
    "approved" JSONB,
    "approved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_insurance_pages_pkey" PRIMARY KEY ("provider_id")
);

-- CreateTable
CREATE TABLE "pet_insurance_referrals" (
    "id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "pet_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'sent',
    "open_key" TEXT,
    "consent_text" TEXT NOT NULL,
    "consent_version" INTEGER NOT NULL,
    "consent_at" TIMESTAMPTZ(3) NOT NULL,
    "withdrawn_at" TIMESTAMPTZ(3),
    "pet_name" TEXT NOT NULL,
    "species" TEXT NOT NULL,
    "breed" TEXT NOT NULL,
    "birth_date" DATE,
    "sex" TEXT NOT NULL,
    "owner_name" TEXT NOT NULL,
    "owner_phone" TEXT NOT NULL,
    "wiped_at" TIMESTAMPTZ(3),
    "partner_deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_insurance_referrals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_farm_services" (
    "id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "about" TEXT NOT NULL DEFAULT '',
    "animals" TEXT[],
    "visit_fee_paise" INTEGER NOT NULL,
    "per_animal_paise" INTEGER NOT NULL DEFAULT 0,
    "travel_per_km_paise" INTEGER NOT NULL DEFAULT 0,
    "free_km" INTEGER NOT NULL DEFAULT 0,
    "minutes" INTEGER NOT NULL DEFAULT 60,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_farm_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_farm_visits" (
    "order_id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "customer_name" TEXT NOT NULL,
    "customer_phone" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "minutes" INTEGER NOT NULL,
    "animal" TEXT NOT NULL,
    "animal_count" INTEGER NOT NULL,
    "farm_name" TEXT NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "address" JSONB NOT NULL,
    "distance_meters" INTEGER NOT NULL,
    "problem" TEXT NOT NULL DEFAULT '',
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_urgent" BOOLEAN NOT NULL DEFAULT false,
    "is_outbreak" BOOLEAN NOT NULL DEFAULT false,
    "outbreak_handled_at" TIMESTAMPTZ(3),
    "outbreak_note" TEXT NOT NULL DEFAULT '',
    "wish_day" DATE,
    "wish_part" TEXT NOT NULL DEFAULT '',
    "reply_by" TIMESTAMPTZ(3) NOT NULL,
    "is_unanswered" BOOLEAN NOT NULL DEFAULT false,
    "starts_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "confirmed_at" TIMESTAMPTZ(3),
    "visit_fee_paise" INTEGER NOT NULL,
    "animals_paise" INTEGER NOT NULL,
    "travel_paise" INTEGER NOT NULL,
    "commission_bps" INTEGER NOT NULL,
    "paid_online_paise" INTEGER NOT NULL DEFAULT 0,
    "paid_cash_paise" INTEGER NOT NULL DEFAULT 0,
    "refund_paise" INTEGER NOT NULL DEFAULT 0,
    "cancel_reason" TEXT NOT NULL DEFAULT '',
    "refusal_reason" TEXT NOT NULL DEFAULT '',
    "checked_in_at" TIMESTAMPTZ(3),
    "check_in_latitude" DOUBLE PRECISION,
    "check_in_longitude" DOUBLE PRECISION,
    "completed_at" TIMESTAMPTZ(3),
    "advice" TEXT NOT NULL DEFAULT '',
    "follow_up_on" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_farm_visits_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "pet_farm_notes" (
    "id" UUID NOT NULL,
    "visit_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "animal" TEXT NOT NULL DEFAULT '',
    "finding" TEXT NOT NULL DEFAULT '',
    "treatment" TEXT NOT NULL DEFAULT '',
    "medicine" TEXT NOT NULL DEFAULT '',
    "dose" TEXT NOT NULL DEFAULT '',
    "course_days" INTEGER NOT NULL DEFAULT 1,
    "milk_days" INTEGER,
    "meat_days" INTEGER,
    "milk_until" DATE,
    "meat_until" DATE,
    "vet_name" TEXT NOT NULL,
    "registration_number" TEXT NOT NULL,
    "made_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_farm_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_shoot_packages" (
    "id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "about" TEXT NOT NULL DEFAULT '',
    "style" TEXT NOT NULL,
    "place" TEXT NOT NULL,
    "meeting_point" TEXT NOT NULL DEFAULT '',
    "minutes" INTEGER NOT NULL,
    "max_animals" INTEGER NOT NULL,
    "max_people" INTEGER NOT NULL,
    "photos" INTEGER NOT NULL,
    "delivery_days" INTEGER NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "extra_photo_paise" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_shoot_packages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_shoots" (
    "order_id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "pet_id" UUID NOT NULL,
    "package_id" UUID NOT NULL,
    "customer_name" TEXT NOT NULL,
    "customer_phone" TEXT NOT NULL,
    "terms" JSONB NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "animals" INTEGER NOT NULL,
    "people" INTEGER NOT NULL,
    "address" JSONB,
    "scares" TEXT NOT NULL DEFAULT '',
    "treats_allowed" BOOLEAN NOT NULL DEFAULT false,
    "no_flash" BOOLEAN NOT NULL DEFAULT false,
    "allows_marketing" BOOLEAN NOT NULL DEFAULT false,
    "reply_by" TIMESTAMPTZ(3) NOT NULL,
    "accepted_at" TIMESTAMPTZ(3),
    "pay_by" TIMESTAMPTZ(3),
    "price_paise" INTEGER NOT NULL,
    "advance_paise" INTEGER NOT NULL,
    "late_bps" INTEGER NOT NULL,
    "max_late_bps" INTEGER NOT NULL,
    "commission_bps" INTEGER NOT NULL,
    "extra_photos" INTEGER NOT NULL DEFAULT 0,
    "extra_paise" INTEGER NOT NULL DEFAULT 0,
    "late_off_paise" INTEGER NOT NULL DEFAULT 0,
    "paid_online_paise" INTEGER NOT NULL DEFAULT 0,
    "refund_paise" INTEGER NOT NULL DEFAULT 0,
    "cancel_reason" TEXT NOT NULL DEFAULT '',
    "cancel_rule" TEXT NOT NULL DEFAULT 'normal',
    "start_code" TEXT NOT NULL,
    "start_code_attempts" INTEGER NOT NULL DEFAULT 0,
    "arrived_at" TIMESTAMPTZ(3),
    "is_repeat" BOOLEAN NOT NULL DEFAULT false,
    "offer" TEXT NOT NULL DEFAULT '',
    "offer_starts_at" TIMESTAMPTZ(3),
    "offer_until" TIMESTAMPTZ(3),
    "shot_at" TIMESTAMPTZ(3),
    "previews_at" TIMESTAMPTZ(3),
    "chosen_at" TIMESTAMPTZ(3),
    "choice_note" TEXT NOT NULL DEFAULT '',
    "deliver_by" DATE,
    "late_days" INTEGER NOT NULL DEFAULT 0,
    "delivered_at" TIMESTAMPTZ(3),
    "keep_until" DATE,
    "files_deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_shoots_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "pet_shoot_photos" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "preview_path" TEXT NOT NULL,
    "is_chosen" BOOLEAN NOT NULL DEFAULT false,
    "final_path" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_shoot_photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_shoot_breaks" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "ended_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_shoot_breaks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_shoot_changes" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "by" TEXT NOT NULL,
    "weather" TEXT NOT NULL,
    "from_at" TIMESTAMPTZ(3) NOT NULL,
    "to_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_shoot_changes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_portfolio_photos" (
    "id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "photo" TEXT NOT NULL,
    "place" TEXT NOT NULL,
    "style" TEXT NOT NULL,
    "words" TEXT NOT NULL DEFAULT '',
    "order_id" UUID,
    "shoot_photo_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_portfolio_photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_products" (
    "id" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "about" TEXT NOT NULL DEFAULT '',
    "images" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "species" TEXT[],
    "sizes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "stages" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "ingredients" TEXT NOT NULL DEFAULT '',
    "allergens" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "material" TEXT NOT NULL DEFAULT '',
    "chew_strength" TEXT NOT NULL DEFAULT '',
    "is_washable" BOOLEAN NOT NULL DEFAULT false,
    "has_small_parts" BOOLEAN NOT NULL DEFAULT false,
    "size_guide" TEXT NOT NULL DEFAULT '',
    "safety_note" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "rejection_reason" TEXT NOT NULL DEFAULT '',
    "suggested_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_product_variants" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "name" TEXT NOT NULL,
    "colour" TEXT NOT NULL DEFAULT '',
    "size" TEXT NOT NULL DEFAULT '',
    "barcode" TEXT,
    "image" TEXT NOT NULL DEFAULT '',
    "net_grams" INTEGER,
    "neck_min_mm" INTEGER,
    "neck_max_mm" INTEGER,
    "pet_min_grams" INTEGER,
    "pet_max_grams" INTEGER,
    "length_min_cm" INTEGER,
    "length_max_cm" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_product_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_shop_terms" (
    "provider_id" UUID NOT NULL,
    "delivery_paise" INTEGER NOT NULL DEFAULT 0,
    "free_from_paise" INTEGER NOT NULL DEFAULT 0,
    "delivery_days" INTEGER NOT NULL DEFAULT 4,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_shop_terms_pkey" PRIMARY KEY ("provider_id")
);

-- CreateTable
CREATE TABLE "pet_shop_offers" (
    "id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_shop_offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_shop_batches" (
    "id" UUID NOT NULL,
    "offer_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "expires_on" DATE,
    "stock" INTEGER NOT NULL,
    "is_stopped" BOOLEAN NOT NULL DEFAULT false,
    "stop_reason" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_shop_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_vet_notes" (
    "id" UUID NOT NULL,
    "pet_id" UUID NOT NULL,
    "vet_name" TEXT NOT NULL,
    "valid_until" DATE NOT NULL,
    "file_path" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_vet_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_shop_orders" (
    "order_id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "pet_id" UUID NOT NULL,
    "customer_name" TEXT NOT NULL,
    "customer_phone" TEXT NOT NULL,
    "address" JSONB NOT NULL,
    "items_paise" INTEGER NOT NULL,
    "delivery_paise" INTEGER NOT NULL,
    "paid_online_paise" INTEGER NOT NULL DEFAULT 0,
    "refund_paise" INTEGER NOT NULL DEFAULT 0,
    "commission_bps" INTEGER NOT NULL,
    "pay_by" TIMESTAMPTZ(3) NOT NULL,
    "pack_by" TIMESTAMPTZ(3),
    "needs_vet_note" BOOLEAN NOT NULL DEFAULT false,
    "vet_note_id" UUID,
    "is_warning_read" BOOLEAN NOT NULL DEFAULT false,
    "carrier" TEXT NOT NULL DEFAULT '',
    "tracking_number" TEXT NOT NULL DEFAULT '',
    "packed_at" TIMESTAMPTZ(3),
    "shipped_at" TIMESTAMPTZ(3),
    "delivered_at" TIMESTAMPTZ(3),
    "return_until" DATE,
    "cancel_reason" TEXT NOT NULL DEFAULT '',
    "fit" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_shop_orders_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "pet_shop_lines" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "offer_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "variant" TEXT NOT NULL,
    "image" TEXT NOT NULL DEFAULT '',
    "quantity" INTEGER NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_shop_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_shop_line_batches" (
    "id" UUID NOT NULL,
    "line_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "is_replacement" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_shop_line_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_shop_returns" (
    "order_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "line_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "offer_id" UUID,
    "wanted" TEXT NOT NULL DEFAULT '',
    "refund_paise" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'requested',
    "answer" TEXT NOT NULL DEFAULT '',
    "due_at" TIMESTAMPTZ(3),
    "carrier" TEXT NOT NULL DEFAULT '',
    "tracking_number" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_shop_returns_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "pet_safety_reports" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "line_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" TEXT NOT NULL DEFAULT 'open',
    "resolution" TEXT NOT NULL DEFAULT '',
    "handled_by" UUID,
    "closed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_safety_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_sitting_services" (
    "id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "about" TEXT NOT NULL DEFAULT '',
    "species" TEXT[],
    "max_pets" INTEGER NOT NULL,
    "minutes" INTEGER,
    "from_clock" TEXT NOT NULL,
    "to_clock" TEXT NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "extra_pet_paise" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_sitting_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_sittings" (
    "order_id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "sitter_ids" UUID[],
    "service_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "service_name" TEXT NOT NULL,
    "minutes" INTEGER,
    "customer_name" TEXT NOT NULL,
    "customer_phone" TEXT NOT NULL,
    "address" JSONB NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "routine" TEXT NOT NULL,
    "food" TEXT NOT NULL,
    "medicine" TEXT NOT NULL DEFAULT '',
    "house_rules" TEXT NOT NULL DEFAULT '',
    "rooms" TEXT NOT NULL,
    "tasks" TEXT[],
    "backup_name" TEXT NOT NULL,
    "backup_phone" TEXT NOT NULL,
    "vet_name" TEXT NOT NULL,
    "vet_phone" TEXT NOT NULL,
    "vet_limit_paise" INTEGER NOT NULL,
    "access_method" TEXT NOT NULL,
    "access_secret" TEXT NOT NULL DEFAULT '',
    "start_code" TEXT NOT NULL,
    "start_code_attempts" INTEGER NOT NULL DEFAULT 0,
    "reply_by" TIMESTAMPTZ(3) NOT NULL,
    "pay_by" TIMESTAMPTZ(3),
    "visit_paise" INTEGER NOT NULL,
    "visit_count" INTEGER NOT NULL,
    "paid_online_paise" INTEGER NOT NULL DEFAULT 0,
    "refund_paise" INTEGER NOT NULL DEFAULT 0,
    "cancel_reason" TEXT NOT NULL DEFAULT '',
    "stopped_at" TIMESTAMPTZ(3),
    "stop_reason" TEXT NOT NULL DEFAULT '',
    "is_key_out" BOOLEAN NOT NULL DEFAULT false,
    "report" TEXT NOT NULL DEFAULT '',
    "ended_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_sittings_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "pet_sitting_pets" (
    "order_id" UUID NOT NULL,
    "pet_id" UUID NOT NULL,

    CONSTRAINT "pet_sitting_pets_pkey" PRIMARY KEY ("order_id","pet_id")
);

-- CreateTable
CREATE TABLE "pet_sitting_visits" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "commission_bps" INTEGER NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'planned',
    "checked_in_at" TIMESTAMPTZ(3),
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "check_in_meters" INTEGER,
    "arrival_asked_at" TIMESTAMPTZ(3),
    "arrival_confirmed_at" TIMESTAMPTZ(3),
    "tasks" JSONB,
    "note" TEXT NOT NULL DEFAULT '',
    "photos" TEXT[],
    "finished_at" TIMESTAMPTZ(3),
    "no_entry_at" TIMESTAMPTZ(3),
    "no_entry_note" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_sitting_visits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_sitting_keys" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL,
    "received_confirmed_at" TIMESTAMPTZ(3),
    "returned_at" TIMESTAMPTZ(3),
    "return_confirmed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_sitting_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_sitting_claims" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "made_by" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "photos" TEXT[],
    "amount_paise" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "answer" TEXT NOT NULL DEFAULT '',
    "settled_paise" INTEGER NOT NULL DEFAULT 0,
    "settled_note" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_sitting_claims_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_sitting_replacements" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'asked',
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_sitting_replacements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_sitting_access" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "visit_id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_sitting_access_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_training_plans" (
    "id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "pet_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "customer_name" TEXT NOT NULL,
    "customer_phone" TEXT NOT NULL,
    "assessment_id" UUID NOT NULL,
    "assessed_on" DATE NOT NULL,
    "lesson_service_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'offered',
    "name" TEXT NOT NULL,
    "goals" TEXT NOT NULL,
    "units" INTEGER NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "valid_days" INTEGER NOT NULL,
    "method" TEXT NOT NULL,
    "is_kind" BOOLEAN NOT NULL,
    "owner_lessons" INTEGER NOT NULL,
    "owner_lesson_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "offered_at" TIMESTAMPTZ(3) NOT NULL,
    "answer_by" TIMESTAMPTZ(3) NOT NULL,
    "accepted_at" TIMESTAMPTZ(3),
    "reason" TEXT NOT NULL DEFAULT '',
    "summary" TEXT NOT NULL DEFAULT '',
    "finished_at" TIMESTAMPTZ(3),
    "continue_asked_at" TIMESTAMPTZ(3),
    "pack_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_training_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_training_skills" (
    "id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'new',

    CONSTRAINT "pet_training_skills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_training_homework" (
    "id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "video_url" TEXT NOT NULL DEFAULT '',
    "done_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_training_homework_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_vehicles" (
    "id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "plate" TEXT NOT NULL,
    "is_closed_cabin" BOOLEAN NOT NULL DEFAULT false,
    "has_ac" BOOLEAN NOT NULL DEFAULT false,
    "has_air_flow" BOOLEAN NOT NULL DEFAULT false,
    "crates_small" INTEGER NOT NULL DEFAULT 0,
    "crates_medium" INTEGER NOT NULL DEFAULT 0,
    "crates_large" INTEGER NOT NULL DEFAULT 0,
    "crates_giant" INTEGER NOT NULL DEFAULT 0,
    "photo" TEXT NOT NULL DEFAULT '',
    "approval_status" TEXT NOT NULL DEFAULT 'pending',
    "refusal_reason" TEXT NOT NULL DEFAULT '',
    "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_vehicles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_trips" (
    "order_id" UUID NOT NULL,
    "pet_id" UUID NOT NULL,
    "provider_id" UUID,
    "vehicle_id" UUID,
    "passed_by" UUID[] DEFAULT ARRAY[]::UUID[],
    "customer_name" TEXT NOT NULL,
    "customer_phone" TEXT NOT NULL,
    "pickup" JSONB NOT NULL,
    "pickup_latitude" DOUBLE PRECISION NOT NULL,
    "pickup_longitude" DOUBLE PRECISION NOT NULL,
    "drop" JSONB NOT NULL,
    "drop_latitude" DOUBLE PRECISION NOT NULL,
    "drop_longitude" DOUBLE PRECISION NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "is_planned" BOOLEAN NOT NULL,
    "meters" INTEGER NOT NULL,
    "minutes" INTEGER NOT NULL,
    "travels_along" BOOLEAN NOT NULL DEFAULT false,
    "is_own_carrier" BOOLEAN NOT NULL DEFAULT false,
    "crate_size" TEXT NOT NULL,
    "handling_note" TEXT NOT NULL DEFAULT '',
    "has_papers" BOOLEAN NOT NULL DEFAULT false,
    "receiver_name" TEXT NOT NULL,
    "receiver_phone" TEXT NOT NULL,
    "absent_plan" TEXT NOT NULL,
    "wait_minutes" INTEGER NOT NULL,
    "contact_name" TEXT NOT NULL DEFAULT '',
    "contact_phone" TEXT NOT NULL DEFAULT '',
    "search_until" TIMESTAMPTZ(3) NOT NULL,
    "assigned_at" TIMESTAMPTZ(3),
    "start_code" TEXT NOT NULL,
    "start_code_attempts" INTEGER NOT NULL DEFAULT 0,
    "return_code" TEXT NOT NULL,
    "return_code_attempts" INTEGER NOT NULL DEFAULT 0,
    "swap_code" TEXT NOT NULL DEFAULT '',
    "swap_code_attempts" INTEGER NOT NULL DEFAULT 0,
    "pickup_arrived_at" TIMESTAMPTZ(3),
    "drop_arrived_at" TIMESTAMPTZ(3),
    "crate_checked_at" TIMESTAMPTZ(3),
    "received_at" TIMESTAMPTZ(3),
    "started_at" TIMESTAMPTZ(3),
    "back_at" TIMESTAMPTZ(3),
    "returned_at" TIMESTAMPTZ(3),
    "start_photo" TEXT NOT NULL DEFAULT '',
    "return_photo" TEXT NOT NULL DEFAULT '',
    "return_note" TEXT NOT NULL DEFAULT '',
    "driven_meters" INTEGER NOT NULL DEFAULT 0,
    "needs_vehicle_at" TIMESTAMPTZ(3),
    "next_provider_id" UUID,
    "next_vehicle_id" UUID,
    "base_paise" INTEGER NOT NULL,
    "km_paise" INTEGER NOT NULL,
    "crate_paise" INTEGER NOT NULL,
    "pickup_wait_paise" INTEGER NOT NULL DEFAULT 0,
    "drop_wait_paise" INTEGER NOT NULL DEFAULT 0,
    "back_paise" INTEGER NOT NULL DEFAULT 0,
    "back_fee_paise" INTEGER NOT NULL,
    "wait_rate_paise" INTEGER NOT NULL,
    "free_wait_minutes" INTEGER NOT NULL,
    "cancel_fee_paise" INTEGER NOT NULL,
    "commission_bps" INTEGER NOT NULL DEFAULT 0,
    "payment_status" TEXT NOT NULL DEFAULT 'due',
    "paid_online_paise" INTEGER NOT NULL DEFAULT 0,
    "paid_cash_paise" INTEGER NOT NULL DEFAULT 0,
    "refund_paise" INTEGER NOT NULL DEFAULT 0,
    "cancel_reason" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_trips_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "pet_trip_points" (
    "order_id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "pet_trip_points_pkey" PRIMARY KEY ("order_id","at")
);

-- CreateTable
CREATE TABLE "pet_trip_events" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pet_trip_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pet_trip_handovers" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "from_provider_id" UUID NOT NULL,
    "to_provider_id" UUID NOT NULL,
    "from_name" TEXT NOT NULL,
    "to_name" TEXT NOT NULL,
    "cash_paise" INTEGER NOT NULL DEFAULT 0,
    "photo" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pet_trip_handovers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pet_adoption_listings_approved_id_key" ON "pet_adoption_listings"("approved_id");

-- CreateIndex
CREATE UNIQUE INDEX "pet_adoption_listings_live_id_key" ON "pet_adoption_listings"("live_id");

-- CreateIndex
CREATE UNIQUE INDEX "pet_adoption_listings_next_id_key" ON "pet_adoption_listings"("next_id");

-- CreateIndex
CREATE INDEX "pet_adoption_listings_provider_id_idx" ON "pet_adoption_listings"("provider_id");

-- CreateIndex
CREATE INDEX "pet_adoption_listings_status_idx" ON "pet_adoption_listings"("status");

-- CreateIndex
CREATE INDEX "pet_adoption_versions_listing_id_idx" ON "pet_adoption_versions"("listing_id");

-- CreateIndex
CREATE INDEX "pet_adoption_versions_state_sent_at_idx" ON "pet_adoption_versions"("state", "sent_at");

-- CreateIndex
CREATE INDEX "pet_adoption_versions_species_idx" ON "pet_adoption_versions"("species");

-- CreateIndex
CREATE INDEX "pet_adoption_versions_photo_hashes_idx" ON "pet_adoption_versions" USING GIN ("photo_hashes");

-- CreateIndex
CREATE INDEX "pet_adoption_applications_listing_id_status_idx" ON "pet_adoption_applications"("listing_id", "status");

-- CreateIndex
CREATE INDEX "pet_adoption_applications_customer_id_idx" ON "pet_adoption_applications"("customer_id");

-- CreateIndex
CREATE INDEX "pet_adoption_applications_provider_id_status_idx" ON "pet_adoption_applications"("provider_id", "status");

-- CreateIndex
CREATE INDEX "pet_adoption_applications_status_answer_by_idx" ON "pet_adoption_applications"("status", "answer_by");

-- CreateIndex
CREATE UNIQUE INDEX "pet_adoption_applications_customer_id_idempotency_key_key" ON "pet_adoption_applications"("customer_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "pet_adoption_questions_application_id_idx" ON "pet_adoption_questions"("application_id");

-- CreateIndex
CREATE UNIQUE INDEX "pet_adoption_follow_ups_application_id_months_key" ON "pet_adoption_follow_ups"("application_id", "months");

-- CreateIndex
CREATE INDEX "pet_adoption_events_listing_id_idx" ON "pet_adoption_events"("listing_id");

-- CreateIndex
CREATE INDEX "pet_adoption_events_application_id_idx" ON "pet_adoption_events"("application_id");

-- CreateIndex
CREATE INDEX "pet_adoption_reports_listing_id_idx" ON "pet_adoption_reports"("listing_id");

-- CreateIndex
CREATE INDEX "pet_adoption_reports_closed_at_idx" ON "pet_adoption_reports"("closed_at");

-- CreateIndex
CREATE INDEX "pet_insurance_pages_status_idx" ON "pet_insurance_pages"("status");

-- CreateIndex
CREATE UNIQUE INDEX "pet_insurance_referrals_open_key_key" ON "pet_insurance_referrals"("open_key");

-- CreateIndex
CREATE INDEX "pet_insurance_referrals_provider_id_status_idx" ON "pet_insurance_referrals"("provider_id", "status");

-- CreateIndex
CREATE INDEX "pet_insurance_referrals_pet_id_idx" ON "pet_insurance_referrals"("pet_id");

-- CreateIndex
CREATE INDEX "pet_insurance_referrals_customer_id_idx" ON "pet_insurance_referrals"("customer_id");

-- CreateIndex
CREATE INDEX "pet_insurance_referrals_wiped_at_created_at_idx" ON "pet_insurance_referrals"("wiped_at", "created_at");

-- CreateIndex
CREATE INDEX "pet_farm_services_provider_id_idx" ON "pet_farm_services"("provider_id");

-- CreateIndex
CREATE INDEX "pet_farm_visits_provider_id_starts_at_idx" ON "pet_farm_visits"("provider_id", "starts_at");

-- CreateIndex
CREATE INDEX "pet_farm_visits_service_id_idx" ON "pet_farm_visits"("service_id");

-- CreateIndex
CREATE INDEX "pet_farm_visits_reply_by_idx" ON "pet_farm_visits"("reply_by");

-- CreateIndex
CREATE INDEX "pet_farm_visits_created_at_idx" ON "pet_farm_visits"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "pet_farm_notes_visit_id_client_id_key" ON "pet_farm_notes"("visit_id", "client_id");

-- CreateIndex
CREATE INDEX "pet_shoot_packages_provider_id_idx" ON "pet_shoot_packages"("provider_id");

-- CreateIndex
CREATE INDEX "pet_shoots_provider_id_starts_at_idx" ON "pet_shoots"("provider_id", "starts_at");

-- CreateIndex
CREATE INDEX "pet_shoots_pet_id_idx" ON "pet_shoots"("pet_id");

-- CreateIndex
CREATE INDEX "pet_shoots_package_id_idx" ON "pet_shoots"("package_id");

-- CreateIndex
CREATE INDEX "pet_shoots_deliver_by_idx" ON "pet_shoots"("deliver_by");

-- CreateIndex
CREATE INDEX "pet_shoots_keep_until_idx" ON "pet_shoots"("keep_until");

-- CreateIndex
CREATE INDEX "pet_shoot_photos_order_id_created_at_idx" ON "pet_shoot_photos"("order_id", "created_at");

-- CreateIndex
CREATE INDEX "pet_shoot_breaks_order_id_created_at_idx" ON "pet_shoot_breaks"("order_id", "created_at");

-- CreateIndex
CREATE INDEX "pet_shoot_changes_order_id_created_at_idx" ON "pet_shoot_changes"("order_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "pet_portfolio_photos_shoot_photo_id_key" ON "pet_portfolio_photos"("shoot_photo_id");

-- CreateIndex
CREATE INDEX "pet_portfolio_photos_provider_id_created_at_idx" ON "pet_portfolio_photos"("provider_id", "created_at");

-- CreateIndex
CREATE INDEX "pet_portfolio_photos_order_id_idx" ON "pet_portfolio_photos"("order_id");

-- CreateIndex
CREATE INDEX "pet_products_status_category_idx" ON "pet_products"("status", "category");

-- CreateIndex
CREATE INDEX "pet_products_suggested_by_id_idx" ON "pet_products"("suggested_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "pet_product_variants_barcode_key" ON "pet_product_variants"("barcode");

-- CreateIndex
CREATE INDEX "pet_product_variants_product_id_idx" ON "pet_product_variants"("product_id");

-- CreateIndex
CREATE INDEX "pet_shop_offers_variant_id_idx" ON "pet_shop_offers"("variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "pet_shop_offers_provider_id_variant_id_key" ON "pet_shop_offers"("provider_id", "variant_id");

-- CreateIndex
CREATE INDEX "pet_shop_batches_variant_id_code_idx" ON "pet_shop_batches"("variant_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "pet_shop_batches_offer_id_code_key" ON "pet_shop_batches"("offer_id", "code");

-- CreateIndex
CREATE INDEX "pet_vet_notes_pet_id_idx" ON "pet_vet_notes"("pet_id");

-- CreateIndex
CREATE INDEX "pet_shop_orders_provider_id_created_at_idx" ON "pet_shop_orders"("provider_id", "created_at");

-- CreateIndex
CREATE INDEX "pet_shop_orders_provider_id_delivered_at_idx" ON "pet_shop_orders"("provider_id", "delivered_at");

-- CreateIndex
CREATE INDEX "pet_shop_orders_pet_id_idx" ON "pet_shop_orders"("pet_id");

-- CreateIndex
CREATE INDEX "pet_shop_orders_vet_note_id_idx" ON "pet_shop_orders"("vet_note_id");

-- CreateIndex
CREATE INDEX "pet_shop_lines_order_id_idx" ON "pet_shop_lines"("order_id");

-- CreateIndex
CREATE INDEX "pet_shop_lines_offer_id_idx" ON "pet_shop_lines"("offer_id");

-- CreateIndex
CREATE INDEX "pet_shop_line_batches_line_id_idx" ON "pet_shop_line_batches"("line_id");

-- CreateIndex
CREATE INDEX "pet_shop_line_batches_batch_id_idx" ON "pet_shop_line_batches"("batch_id");

-- CreateIndex
CREATE INDEX "pet_shop_returns_status_due_at_idx" ON "pet_shop_returns"("status", "due_at");

-- CreateIndex
CREATE INDEX "pet_safety_reports_order_id_idx" ON "pet_safety_reports"("order_id");

-- CreateIndex
CREATE INDEX "pet_safety_reports_line_id_idx" ON "pet_safety_reports"("line_id");

-- CreateIndex
CREATE INDEX "pet_safety_reports_status_created_at_idx" ON "pet_safety_reports"("status", "created_at");

-- CreateIndex
CREATE INDEX "pet_sitting_services_provider_id_idx" ON "pet_sitting_services"("provider_id");

-- CreateIndex
CREATE INDEX "pet_sittings_provider_id_idx" ON "pet_sittings"("provider_id");

-- CreateIndex
CREATE INDEX "pet_sittings_service_id_idx" ON "pet_sittings"("service_id");

-- CreateIndex
CREATE INDEX "pet_sittings_sitter_ids_idx" ON "pet_sittings" USING GIN ("sitter_ids");

-- CreateIndex
CREATE INDEX "pet_sittings_reply_by_idx" ON "pet_sittings"("reply_by");

-- CreateIndex
CREATE INDEX "pet_sittings_pay_by_idx" ON "pet_sittings"("pay_by");

-- CreateIndex
CREATE INDEX "pet_sittings_ends_at_idx" ON "pet_sittings"("ends_at");

-- CreateIndex
CREATE INDEX "pet_sittings_ended_at_idx" ON "pet_sittings"("ended_at");

-- CreateIndex
CREATE INDEX "pet_sitting_pets_pet_id_idx" ON "pet_sitting_pets"("pet_id");

-- CreateIndex
CREATE INDEX "pet_sitting_visits_provider_id_starts_at_idx" ON "pet_sitting_visits"("provider_id", "starts_at");

-- CreateIndex
CREATE INDEX "pet_sitting_visits_state_starts_at_idx" ON "pet_sitting_visits"("state", "starts_at");

-- CreateIndex
CREATE UNIQUE INDEX "pet_sitting_visits_order_id_starts_at_key" ON "pet_sitting_visits"("order_id", "starts_at");

-- CreateIndex
CREATE INDEX "pet_sitting_keys_order_id_idx" ON "pet_sitting_keys"("order_id");

-- CreateIndex
CREATE INDEX "pet_sitting_keys_provider_id_idx" ON "pet_sitting_keys"("provider_id");

-- CreateIndex
CREATE INDEX "pet_sitting_claims_order_id_idx" ON "pet_sitting_claims"("order_id");

-- CreateIndex
CREATE INDEX "pet_sitting_claims_status_idx" ON "pet_sitting_claims"("status");

-- CreateIndex
CREATE INDEX "pet_sitting_replacements_order_id_idx" ON "pet_sitting_replacements"("order_id");

-- CreateIndex
CREATE INDEX "pet_sitting_replacements_provider_id_status_idx" ON "pet_sitting_replacements"("provider_id", "status");

-- CreateIndex
CREATE INDEX "pet_sitting_replacements_status_ends_at_idx" ON "pet_sitting_replacements"("status", "ends_at");

-- CreateIndex
CREATE INDEX "pet_sitting_access_order_id_idx" ON "pet_sitting_access"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "pet_training_plans_pack_id_key" ON "pet_training_plans"("pack_id");

-- CreateIndex
CREATE INDEX "pet_training_plans_provider_id_created_at_idx" ON "pet_training_plans"("provider_id", "created_at");

-- CreateIndex
CREATE INDEX "pet_training_plans_pet_id_idx" ON "pet_training_plans"("pet_id");

-- CreateIndex
CREATE INDEX "pet_training_plans_customer_id_created_at_idx" ON "pet_training_plans"("customer_id", "created_at");

-- CreateIndex
CREATE INDEX "pet_training_plans_assessment_id_idx" ON "pet_training_plans"("assessment_id");

-- CreateIndex
CREATE INDEX "pet_training_plans_lesson_service_id_idx" ON "pet_training_plans"("lesson_service_id");

-- CreateIndex
CREATE INDEX "pet_training_plans_status_answer_by_idx" ON "pet_training_plans"("status", "answer_by");

-- CreateIndex
CREATE INDEX "pet_training_skills_plan_id_idx" ON "pet_training_skills"("plan_id");

-- CreateIndex
CREATE INDEX "pet_training_homework_plan_id_idx" ON "pet_training_homework"("plan_id");

-- CreateIndex
CREATE INDEX "pet_vehicles_approval_status_requested_at_idx" ON "pet_vehicles"("approval_status", "requested_at");

-- CreateIndex
CREATE UNIQUE INDEX "pet_vehicles_provider_id_plate_key" ON "pet_vehicles"("provider_id", "plate");

-- CreateIndex
CREATE INDEX "pet_trips_provider_id_starts_at_idx" ON "pet_trips"("provider_id", "starts_at");

-- CreateIndex
CREATE INDEX "pet_trips_pet_id_idx" ON "pet_trips"("pet_id");

-- CreateIndex
CREATE INDEX "pet_trips_vehicle_id_idx" ON "pet_trips"("vehicle_id");

-- CreateIndex
CREATE INDEX "pet_trips_next_provider_id_idx" ON "pet_trips"("next_provider_id");

-- CreateIndex
CREATE INDEX "pet_trips_next_vehicle_id_idx" ON "pet_trips"("next_vehicle_id");

-- CreateIndex
CREATE INDEX "pet_trips_search_until_idx" ON "pet_trips"("search_until");

-- CreateIndex
CREATE INDEX "pet_trip_points_at_idx" ON "pet_trip_points"("at");

-- CreateIndex
CREATE INDEX "pet_trip_events_order_id_at_idx" ON "pet_trip_events"("order_id", "at");

-- CreateIndex
CREATE INDEX "pet_trip_handovers_order_id_idx" ON "pet_trip_handovers"("order_id");

-- CreateIndex
CREATE INDEX "pet_trip_handovers_from_provider_id_idx" ON "pet_trip_handovers"("from_provider_id");

-- CreateIndex
CREATE INDEX "pet_bookings_pack_id_idx" ON "pet_bookings"("pack_id");

-- AddForeignKey
ALTER TABLE "pet_adoption_listings" ADD CONSTRAINT "pet_adoption_listings_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_adoption_listings" ADD CONSTRAINT "pet_adoption_listings_live_id_fkey" FOREIGN KEY ("live_id") REFERENCES "pet_adoption_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_adoption_listings" ADD CONSTRAINT "pet_adoption_listings_next_id_fkey" FOREIGN KEY ("next_id") REFERENCES "pet_adoption_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_adoption_versions" ADD CONSTRAINT "pet_adoption_versions_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "pet_adoption_listings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_adoption_applications" ADD CONSTRAINT "pet_adoption_applications_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "pet_adoption_listings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_adoption_questions" ADD CONSTRAINT "pet_adoption_questions_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "pet_adoption_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_adoption_follow_ups" ADD CONSTRAINT "pet_adoption_follow_ups_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "pet_adoption_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_adoption_events" ADD CONSTRAINT "pet_adoption_events_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "pet_adoption_listings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_adoption_events" ADD CONSTRAINT "pet_adoption_events_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "pet_adoption_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_adoption_reports" ADD CONSTRAINT "pet_adoption_reports_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "pet_adoption_listings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_insurance_pages" ADD CONSTRAINT "pet_insurance_pages_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_insurance_referrals" ADD CONSTRAINT "pet_insurance_referrals_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_insurance_referrals" ADD CONSTRAINT "pet_insurance_referrals_pet_id_fkey" FOREIGN KEY ("pet_id") REFERENCES "pet_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_farm_services" ADD CONSTRAINT "pet_farm_services_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_farm_visits" ADD CONSTRAINT "pet_farm_visits_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_farm_visits" ADD CONSTRAINT "pet_farm_visits_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_farm_visits" ADD CONSTRAINT "pet_farm_visits_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "pet_farm_services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_farm_notes" ADD CONSTRAINT "pet_farm_notes_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "pet_farm_visits"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_shoot_packages" ADD CONSTRAINT "pet_shoot_packages_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_shoots" ADD CONSTRAINT "pet_shoots_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_shoots" ADD CONSTRAINT "pet_shoots_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_shoots" ADD CONSTRAINT "pet_shoots_pet_id_fkey" FOREIGN KEY ("pet_id") REFERENCES "pet_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_shoots" ADD CONSTRAINT "pet_shoots_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "pet_shoot_packages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_shoot_photos" ADD CONSTRAINT "pet_shoot_photos_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pet_shoots"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_shoot_breaks" ADD CONSTRAINT "pet_shoot_breaks_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pet_shoots"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_shoot_changes" ADD CONSTRAINT "pet_shoot_changes_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pet_shoots"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_product_variants" ADD CONSTRAINT "pet_product_variants_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "pet_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_shop_terms" ADD CONSTRAINT "pet_shop_terms_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_shop_offers" ADD CONSTRAINT "pet_shop_offers_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_shop_offers" ADD CONSTRAINT "pet_shop_offers_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "pet_product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_shop_batches" ADD CONSTRAINT "pet_shop_batches_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "pet_shop_offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_vet_notes" ADD CONSTRAINT "pet_vet_notes_pet_id_fkey" FOREIGN KEY ("pet_id") REFERENCES "pet_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_shop_orders" ADD CONSTRAINT "pet_shop_orders_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_shop_orders" ADD CONSTRAINT "pet_shop_orders_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_shop_orders" ADD CONSTRAINT "pet_shop_orders_pet_id_fkey" FOREIGN KEY ("pet_id") REFERENCES "pet_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_shop_orders" ADD CONSTRAINT "pet_shop_orders_vet_note_id_fkey" FOREIGN KEY ("vet_note_id") REFERENCES "pet_vet_notes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_shop_lines" ADD CONSTRAINT "pet_shop_lines_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pet_shop_orders"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_shop_line_batches" ADD CONSTRAINT "pet_shop_line_batches_line_id_fkey" FOREIGN KEY ("line_id") REFERENCES "pet_shop_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_shop_line_batches" ADD CONSTRAINT "pet_shop_line_batches_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "pet_shop_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_shop_returns" ADD CONSTRAINT "pet_shop_returns_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pet_shop_orders"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_safety_reports" ADD CONSTRAINT "pet_safety_reports_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pet_shop_orders"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_safety_reports" ADD CONSTRAINT "pet_safety_reports_line_id_fkey" FOREIGN KEY ("line_id") REFERENCES "pet_shop_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_sitting_services" ADD CONSTRAINT "pet_sitting_services_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_sittings" ADD CONSTRAINT "pet_sittings_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_sittings" ADD CONSTRAINT "pet_sittings_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_sittings" ADD CONSTRAINT "pet_sittings_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "pet_sitting_services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_sitting_pets" ADD CONSTRAINT "pet_sitting_pets_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pet_sittings"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_sitting_pets" ADD CONSTRAINT "pet_sitting_pets_pet_id_fkey" FOREIGN KEY ("pet_id") REFERENCES "pet_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_sitting_visits" ADD CONSTRAINT "pet_sitting_visits_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pet_sittings"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_sitting_keys" ADD CONSTRAINT "pet_sitting_keys_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pet_sittings"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_sitting_claims" ADD CONSTRAINT "pet_sitting_claims_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pet_sittings"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_sitting_replacements" ADD CONSTRAINT "pet_sitting_replacements_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pet_sittings"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_sitting_access" ADD CONSTRAINT "pet_sitting_access_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pet_sittings"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_training_plans" ADD CONSTRAINT "pet_training_plans_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_training_plans" ADD CONSTRAINT "pet_training_plans_pet_id_fkey" FOREIGN KEY ("pet_id") REFERENCES "pet_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_training_plans" ADD CONSTRAINT "pet_training_plans_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "pet_packs"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_training_skills" ADD CONSTRAINT "pet_training_skills_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "pet_training_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_training_homework" ADD CONSTRAINT "pet_training_homework_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "pet_training_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_vehicles" ADD CONSTRAINT "pet_vehicles_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_trips" ADD CONSTRAINT "pet_trips_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_trips" ADD CONSTRAINT "pet_trips_pet_id_fkey" FOREIGN KEY ("pet_id") REFERENCES "pet_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_trips" ADD CONSTRAINT "pet_trips_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "pet_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_trips" ADD CONSTRAINT "pet_trips_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "pet_vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_trip_points" ADD CONSTRAINT "pet_trip_points_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pet_trips"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_trip_events" ADD CONSTRAINT "pet_trip_events_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pet_trips"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_trip_handovers" ADD CONSTRAINT "pet_trip_handovers_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pet_trips"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pet_bookings" ADD CONSTRAINT "pet_bookings_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "pet_packs"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

